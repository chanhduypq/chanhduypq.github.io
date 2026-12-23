/* Dựng TẤT ĐỊNH các hình học sinh hay nhờ vẽ — bản JS của `services/figure_rules.py` (23-12).

   Vì sao có tệp này: bản GitHub Pages không có Python, mà tab "Vẽ hình" và bóng nói "Hỏi đáp toán"
   trên máy dựng hình quen (tam giác vuông/cân/đều + đường cao, trung tuyến…; hình vuông, chữ nhật,
   bình hành, thoi, thang; đường tròn với dây, đường kính, tiếp tuyến) bằng bộ luật này trước khi
   nhờ AI. Không có bản JS thì cùng một đề, Pages vẽ khác máy (hoặc phải chờ AI).

   LUẬT CHÉP: mỗi hàm dưới đây khớp một hàm cùng tên bên Python, cùng thứ tự nhánh, cùng mẫu regex,
   cùng thứ tự điểm. `tests/test_figure_parity.py` chạy cả hai bản trên một bộ đề và so chuỗi SVG
   từng ký tự — sửa một bên mà quên bên kia là test đỏ.

   Hai chỗ JS khác Python về ngữ nghĩa nên phải bù tay:
   * Python NÉM lỗi khi chia cho 0 hay căn số âm (bộ dựng đó trả None, thử bộ kế); JS lặng lẽ ra
     Infinity/NaN. `finite()` kiểm mọi toạ độ ở cuối mỗi bộ dựng để ra cùng một kết luận.
   * `\b` của Python hiểu chữ Unicode, của JS chỉ hiểu ASCII. Chữ đem so đều đã gấp dấu (ASCII),
     riêng `_lengths` đọc chữ GỐC nên dùng lookbehind Unicode thay cho `\b`.

   Đầu ra cùng định dạng cảnh nội bộ của `demo_ai.js` (`points` là Map) để đi tiếp qua
   `validateScene` + `renderScene`. */
(function () {
  "use strict";

  var NUM = "(\\d+(?:[.,]\\d+)?)";

  function fold(text) {
    return String(text == null ? "" : text).toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/\u0111/g, "d");
  }

  function num(s) {
    var v = parseFloat(String(s).replace(",", "."));
    return isNaN(v) ? null : v;
  }

  /** Bỏ dấu nhưng giữ chữ HOA (tên điểm) — "Góc B" -> "goc B". */
  function foldKeepCase(text) {
    // Cặp ký hiệu công thức ($...$, \(...\), \[...\]) bị bỏ như Python `_fold_keep_case`.
    var t = String(text == null ? "" : text).replace(/\\[()\[\]]|\$/g, " ")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0111/g, "d").replace(/\u0110/g, "D");
    return t.replace(/[A-Za-z]+/g, function (w) {
      return (w.length <= 4 && w === w.toUpperCase()) ? w : w.toLowerCase();
    });
  }

  function findAll(re, text) {
    var out = [], m, g = new RegExp(re.source, re.flags.indexOf("g") >= 0 ? re.flags : re.flags + "g");
    while ((m = g.exec(text)) !== null) {
      out.push(m);
      if (m[0] === "") g.lastIndex += 1;
    }
    return out;
  }

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  function lengths(text) {
    var out = {};
    findAll(new RegExp("(?<![\\p{L}\\p{N}_])([A-Z]{2})\\s*=\\s*" + NUM, "u"), text).forEach(function (m) {
      var pair = m[1], v = num(m[2]);
      if (!has(out, pair)) out[pair] = v;
      var rev = pair.charAt(1) + pair.charAt(0);
      if (!has(out, rev)) out[rev] = v;
    });
    return out;
  }

  /** {B: 60} từ "góc B = 60°", "góc ABC = 60 độ", "\hat{B} = 60". */
  function angles(text) {
    var out = {};
    findAll(new RegExp("(?:goc|\\\\hat\\{?)\\s*([A-Z]{1,3})\\}?\\s*(?:=|bang)\\s*" + NUM),
            foldKeepCase(text)).forEach(function (m) {
      var name = m[1];
      out[name.length === 3 ? name.charAt(1) : name.charAt(0)] = num(m[2]);
    });
    return out;
  }

  /* ---------------------------------------------------------------- hình học phẳng */

  function foot(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1];
    var t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
    return [[a[0] + t * dx, a[1] + t * dy], t];
  }
  function mid(a, b) { return [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0]; }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function radians(d) { return d * Math.PI / 180; }

  function intersect(p1, p2, p3, p4) {
    var d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
    if (Math.abs(d) < 1e-12) return null;
    var a = p1[0] * p2[1] - p1[1] * p2[0];
    var b = p3[0] * p4[1] - p3[1] * p4[0];
    return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d,
            (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
  }

  function sameSet(x, y) {
    return x.length === y.length && x.every(function (v) { return y.indexOf(v) >= 0; }) &&
      y.every(function (v) { return x.indexOf(v) >= 0; });
  }
  function uniq(arr) { return arr.filter(function (v, i) { return arr.indexOf(v) === i; }); }

  var SAME = 1e-6;     // hai điểm gần hơn ngưỡng này (theo đơn vị đề) là MỘT điểm: "E trùng B"

  function Scene() {
    this.points = new Map();
    this.segments = []; this.polygons = [];
    this.circles = []; this.right_angles = []; this.equal = []; this.parallel = [];
    this.aliases = {};                 // tên dựng ra -> tên điểm có sẵn trùng toạ độ
    this.aliasOrder = [];
  }
  Scene.prototype.name = function (n) { return has(this.aliases, n) ? this.aliases[n] : n; };
  Scene.prototype.has = function (n) { return this.points.has(n) || has(this.aliases, n); };
  Scene.prototype.add = function (n, xy) {
    var hit = null;
    this.points.forEach(function (q, old) {
      if (hit === null &&
          Math.hypot(q[0] - xy[0], q[1] - xy[1]) <= SAME * Math.max(1.0, Math.abs(q[0]) + Math.abs(q[1]))) {
        hit = old;
      }
    });
    if (hit !== null) {
      this.aliases[n] = hit;
      this.aliasOrder.push(n);
      return hit;
    }
    this.points.set(n, [Number(xy[0]), Number(xy[1])]);
    return n;
  };
  Scene.prototype.seg = function (a, b, dashed) {
    if (a === b) return;
    var key = uniq([a, b]);
    if (this.segments.some(function (s) { return sameSet(uniq([s[0], s[1]]), key); })) return;
    this.segments.push(dashed ? [a, b, "d"] : [a, b]);
  };
  Scene.prototype.out = function () {
    var labels = [], self = this;
    this.points.forEach(function (_p, n) {
      var same = self.aliasOrder.filter(function (a) { return self.aliases[a] === n; });
      labels.push({at: n, text: [n].concat(same).join(" \u2261 ")});
    });
    var scene = {points: this.points, segments: this.segments, polygons: this.polygons,
                 circles: this.circles, right_angles: this.right_angles, labels: labels,
                 arcs: [], curves: [], axes: null, parallel: this.parallel, equal: this.equal};
    if (this.aliasOrder.length) {
      var al = {};
      this.aliasOrder.forEach(function (a) { al[a] = self.aliases[a]; });
      scene.aliases = al;
      scene.note = "Theo đúng dữ kiện của đề, điểm " + this.aliasOrder.map(function (a) {
        return a + " trùng " + self.aliases[a];
      }).join(", ") + " — hình vẫn vẽ, nhưng em nên kiểm tra lại đề (có thể chép nhầm tên điểm " +
        "hoặc tên tia).";
    }
    return scene;
  };

  /* ---------------------------------------------------------------- tam giác */

  var TRI = /tam\s*giac\s+(?:(?:deu|vuong\s*can|vuong|can|nhon|tu)\s+)?([A-Z])([A-Z])([A-Z])(?![A-Za-z])/;

  function or_() {
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) return arguments[i];
    return arguments.length ? arguments[arguments.length - 1] : null;
  }
  function get(L, key) { return has(L, key) ? L[key] : null; }

  /** [a, b, c] — cạnh đối diện đỉnh names[0], [1], [2] (apex = names[0]); null khi vô lý. */
  function triangleSides(names, kind, L, ang) {
    var A = names[0], B = names[1], C = names[2];
    var c = get(L, A + B), b = get(L, A + C), a = get(L, B + C);
    var leg;
    if (kind === "deu") {
      var first = [a, b, c].filter(function (v) { return v; })[0] || null;
      var s = or_(first, get(L, "_canh"), 4.0);
      return [s, s, s];
    }
    if (kind === "vuong" || kind === "vuong_can") {
      if (kind === "vuong_can") {
        leg = or_(c, b, a ? (a / Math.sqrt(2)) : null, 4.0);
        return [leg * Math.sqrt(2), leg, leg];
      }
      if (b && c) return [Math.hypot(b, c), b, c];
      if (a && (b || c)) {
        leg = b || c;
        if (a <= leg) return null;
        var other = Math.sqrt(a * a - leg * leg);
        return b ? [a, leg, other] : [a, other, leg];
      }
      if (b || c) {
        leg = b || c;
        return b ? [Math.hypot(leg, leg * 4 / 3.0), leg, leg * 4 / 3.0]
                 : [Math.hypot(leg, leg * 4 / 3.0), leg * 4 / 3.0, leg];
      }
      var ra = or_(get(ang, B), get(ang, C));
      if (a && ra) {
        var angB = has(ang, B) ? radians(ang[B]) : radians(90 - ang[C]);
        return [a, a * Math.sin(angB), a * Math.cos(angB)];
      }
      return [5.0, 3.0, 4.0];
    }
    if (kind === "can") {
      leg = c || b;
      if (leg && a) return a < 2 * leg ? [a, leg, leg] : null;
      if (leg && has(ang, A)) return [2 * leg * Math.sin(radians(ang[A]) / 2), leg, leg];
      if (leg) return [leg * 1.2, leg, leg];
      if (a) return [a, a * 0.85, a * 0.85];
      return [4.8, 4.0, 4.0];
    }
    // tam giác thường
    if (a && b && c) {
      if (a + b <= c || a + c <= b || b + c <= a) return null;
      return [a, b, c];
    }
    if (b && c && has(ang, A)) {
      return [Math.sqrt(b * b + c * c - 2 * b * c * Math.cos(radians(ang[A]))), b, c];
    }
    if (a && c && has(ang, B)) {
      return [a, Math.sqrt(a * a + c * c - 2 * a * c * Math.cos(radians(ang[B]))), c];
    }
    if (a && b && has(ang, C)) {
      return [a, b, Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(radians(ang[C])))];
    }
    if (a && has(ang, B) && has(ang, C)) {
      var angA = radians(180 - ang[B] - ang[C]);
      if (angA <= 0) return null;
      return [a, a * Math.sin(radians(ang[B])) / Math.sin(angA),
              a * Math.sin(radians(ang[C])) / Math.sin(angA)];
    }
    var known = [a, b, c].filter(function (v) { return v; });
    var base = known.length ? known[0] : 5.0;
    // Không đủ dữ kiện: tam giác nhọn "đẹp" 5-6-4.5 co theo cạnh đã biết.
    var ratio = {0: 6.0, 1: 5.0, 2: 4.5};
    var scale = base / (known.length ? ratio[[a, b, c].indexOf(known[0])] : 6.0);
    return [a || 6.0 * scale, b || 5.0 * scale, c || 4.5 * scale];
  }

  function triangle(text) {
    var raw = foldKeepCase(text);
    var m = TRI.exec(raw);
    if (!m) return null;
    var letters = [m[1], m[2], m[3]];
    if (uniq(letters).length < 3) return null;
    var L = lengths(text);
    var sideM = new RegExp("canh\\s*(?:bang|=|la)?\\s*" + NUM).exec(raw);
    if (sideM) L._canh = num(sideM[1]);
    var ang = angles(text);
    var kind = "", apex = letters[0];
    var km = /vuong\s*can\s*tai\s*([a-z])\b/.exec(raw.toLowerCase());
    var special = /(vuong\s*can|vuong|can)\s*tai\s*([A-Za-z])\b/.exec(raw);
    if (special && letters.indexOf(special[2].toUpperCase()) >= 0) {
      var word = special[1].toLowerCase().replace(/\s+/g, "");
      kind = {vuongcan: "vuong_can", vuong: "vuong", can: "can"}[word];
      apex = special[2].toUpperCase();
    } else if (/tam\s*giac\s+[A-Z]{3}\s+deu|\bdeu\b/.test(raw)) {
      kind = "deu";
    } else if (km) {
      kind = "vuong_can";
    }
    var others = letters.filter(function (n) { return n !== apex; });
    var names = [apex].concat(others);
    var sides = triangleSides(names, kind, L, ang);
    if (!sides) return null;
    var a = sides[0], b = sides[1], c = sides[2];
    var s = new Scene();
    var B = [0.0, 0.0], C = [a, 0.0];
    var x = (c * c - b * b + a * a) / (2 * a);
    var y2 = c * c - x * x;
    if (!(y2 > 1e-9)) return null;
    var A = [x, Math.sqrt(y2)];
    s.points.set(names[0], A);
    s.points.set(names[1], B);
    s.points.set(names[2], C);
    s.polygons.push(letters.slice());
    if (kind === "vuong" || kind === "vuong_can") s.right_angles.push([names[1], names[0], names[2]]);
    if (kind === "can" || kind === "vuong_can") s.equal.push([[names[0], names[1]], [names[0], names[2]]]);
    if (kind === "deu") {
      s.equal.push([[names[0], names[1]], [names[0], names[2]], [names[1], names[2]]]);
    }
    triangleExtras(text, s, letters);
    constructions(text, s);
    return s.out();
  }

  function freeName(points, prefer) {
    for (var i = 0; i < prefer.length; i++) if (!points.has(prefer[i])) return prefer[i];
    return "O1";
  }

  function triangleExtras(text, s, tri) {
    var P = s.points;
    var raw = foldKeepCase(text);
    function opposite(v) { var o = tri.filter(function (n) { return n !== v; }); return [o[0], o[1]]; }

    // Trung điểm: "M là trung điểm (của) BC", "M, N lần lượt là trung điểm của AB, AC"
    findAll(/([A-Z](?:\s*,\s*[A-Z])*)\s+(?:lan\s*luot\s+)?la\s+trung\s*diem\s+(?:cua\s+)?((?:[A-Z]{2})(?:\s*(?:,|va)\s*[A-Z]{2})*)/,
            raw).forEach(function (m) {
      var ns = m[1].match(/[A-Z]/g) || [], ss = m[2].match(/[A-Z]{2}/g) || [];
      for (var i = 0; i < Math.min(ns.length, ss.length); i++) {
        var n = ns[i], sd = ss[i];
        if (P.has(sd[0]) && P.has(sd[1]) && !P.has(n)) {
          P.set(n, mid(P.get(sd[0]), P.get(sd[1])));
          s.equal.push([[sd[0], n], [n, sd[1]]]);
        }
      }
    });
    findAll(/trung\s*diem\s+([A-Z])\s+(?:cua\s+)?(?:canh\s+)?([A-Z]{2})/, raw).forEach(function (m) {
      var n = m[1], sd = m[2];
      if (P.has(sd[0]) && P.has(sd[1]) && !P.has(n)) {
        P.set(n, mid(P.get(sd[0]), P.get(sd[1])));
        s.equal.push([[sd[0], n], [n, sd[1]]]);
      }
    });
    // Đường cao / trung tuyến / phân giác "đường cao AH"
    findAll(/(duong\s*cao|trung\s*tuyen|phan\s*giac)\s+([A-Z])([A-Z])\b/, raw).forEach(function (m) {
      var v = m[2], n = m[3];
      if (tri.indexOf(v) < 0 || tri.indexOf(n) >= 0) return;
      var pq = opposite(v), p = pq[0], q = pq[1];
      var w = m[1].replace(/\s+/g, "");
      if (w === "duongcao") {
        var ft = foot(P.get(v), P.get(p), P.get(q)), f = ft[0], t = ft[1];
        P.set(n, f);
        s.right_angles.push([v, n, dist(f, P.get(q)) > 1e-6 ? q : p]);
        if (t < 0 || t > 1) s.seg(t < 0 ? p : q, n, true);   // chân ngoài cạnh: kéo dài nét đứt
      } else if (w === "trungtuyen") {
        P.set(n, mid(P.get(p), P.get(q)));
        s.equal.push([[p, n], [n, q]]);
      } else {
        var dp = dist(P.get(v), P.get(p)), dq = dist(P.get(v), P.get(q));
        var k = dp / (dp + dq), pp = P.get(p), qq = P.get(q);
        P.set(n, [pp[0] + k * (qq[0] - pp[0]), pp[1] + k * (qq[1] - pp[1])]);
      }
      s.seg(v, n);
    });
    // Đường trung bình "đường trung bình MN" (hai đầu phải đã có)
    findAll(/duong\s*trung\s*binh\s+([A-Z])([A-Z])\b/, raw).forEach(function (m) {
      if (P.has(m[1]) && P.has(m[2])) s.seg(m[1], m[2]);
    });
    var A_ = P.get(tri[0]), B_ = P.get(tri[1]), C_ = P.get(tri[2]);
    if (/(duong\s*tron\s*)?ngoai\s*tiep/.test(raw)) {
      var d = 2 * (A_[0] * (B_[1] - C_[1]) + B_[0] * (C_[1] - A_[1]) + C_[0] * (A_[1] - B_[1]));
      if (Math.abs(d) > 1e-12) {
        var sa = A_[0] * A_[0] + A_[1] * A_[1], sb = B_[0] * B_[0] + B_[1] * B_[1];
        var sc = C_[0] * C_[0] + C_[1] * C_[1];
        var ux = (sa * (B_[1] - C_[1]) + sb * (C_[1] - A_[1]) + sc * (A_[1] - B_[1])) / d;
        var uy = (sa * (C_[0] - B_[0]) + sb * (A_[0] - C_[0]) + sc * (B_[0] - A_[0])) / d;
        var name = freeName(P, ["O", "I", "K"]);
        P.set(name, [ux, uy]);
        s.circles.push({center: name, r: dist([ux, uy], A_)});
      }
    }
    if (/(duong\s*tron\s*)?noi\s*tiep/.test(raw)) {
      var a = dist(B_, C_), b = dist(A_, C_), c = dist(A_, B_);
      var per = a + b + c;
      var ix = (a * A_[0] + b * B_[0] + c * C_[0]) / per;
      var iy = (a * A_[1] + b * B_[1] + c * C_[1]) / per;
      var area = Math.abs((B_[0] - A_[0]) * (C_[1] - A_[1]) - (C_[0] - A_[0]) * (B_[1] - A_[1])) / 2;
      var nm = freeName(P, ["I", "O", "K"]);
      P.set(nm, [ix, iy]);
      s.circles.push({center: nm, r: 2 * area / per});
    }
  }

  /* ---------------------------------------------------------------- bước dựng theo lời đề
     Bản JS của `_constructions` (services/figure_rules.py): trung điểm, tia đối, kẻ song song /
     vuông góc cắt tại một điểm, giao điểm — theo ĐÚNG thứ tự đề viết. */
  var C_MID = new RegExp("\\b([A-Z])\\s+la\\s+trung\\s*diem\\s+(?:cua\\s+)?(?:doan\\s+(?:thang\\s+)?)?([A-Z])([A-Z])\\b");
  var C_EXT = new RegExp("tia\\s+doi\\s+cua\\s+tia\\s+([A-Z])([A-Z])\\s*,?\\s*(?:lay\\s+)?(?:diem\\s+)?([A-Z])\\s+" +
                         "sao\\s+cho\\s+([A-Z])([A-Z])\\s*=\\s*(?:([A-Z])([A-Z])\\b|" + NUM + ")");
  var C_LINE = new RegExp("qua\\s+([A-Z])\\s+ke\\s+(?:duong\\s+thang\\s+)?(song\\s*song|vuong\\s*goc)\\s+voi\\s+" +
                          "(?:duong\\s+thang\\s+|canh\\s+)?([A-Z])([A-Z])\\s*,?\\s*(?:no\\s+)?cat\\s+" +
                          "(?:duong\\s+thang\\s+|canh\\s+|tia\\s+|doan\\s+(?:thang\\s+)?)?([A-Z])([A-Z])\\s+" +
                          "(?:o|tai)\\s+([A-Z])\\b");
  var C_CUT = /\b([A-Z])([A-Z])\s+cat\s+([A-Z])([A-Z])\s+tai\s+([A-Z])\b/;

  function constructions(text, s) {
    var raw = foldKeepCase(text), steps = [];
    [["mid", C_MID], ["ext", C_EXT], ["line", C_LINE], ["cut", C_CUT]].forEach(function (pair) {
      findAll(pair[1], raw).forEach(function (m) {
        steps.push({pos: m.index, kind: pair[0], g: m.slice(1)});
      });
    });
    steps.sort(function (x, y) {
      return x.pos - y.pos || (x.kind < y.kind ? -1 : (x.kind > y.kind ? 1 : 0));
    });
    var done = {};
    for (var round = 0; round < 3; round++) {
      var moved = false;
      steps.forEach(function (st) {
        var key = st.pos + "|" + st.kind;
        if (done[key]) return;
        if (construct(s, st.kind, st.g)) { done[key] = 1; moved = true; }
      });
      if (!moved) break;
    }
  }

  function construct(s, kind, g) {
    var P = s.points, got, i;
    function pt(n) { return P.get(n); }
    if (kind === "mid") {
      var n = g[0], a = s.name(g[1]), b = s.name(g[2]);
      if (s.has(n) || !P.has(a) || !P.has(b) || a === b) return false;
      got = s.add(n, mid(pt(a), pt(b)));
      s.seg(a, b);
      if (got === n) s.equal.push([[a, n], [n, b]]);
      return true;
    }
    if (kind === "ext") {
      var x = s.name(g[0]), y = s.name(g[1]), ne = g[2], length;
      if (s.has(ne) || !P.has(x) || !P.has(y) || x === y) return false;
      if (g[5]) {
        var p1 = s.name(g[5]), q1 = s.name(g[6]);
        if (!P.has(p1) || !P.has(q1)) return false;
        length = dist(pt(p1), pt(q1));
      } else {
        length = num(g[7]);
      }
      var d = dist(pt(x), pt(y));
      if (!length || d <= 1e-12) return false;
      var ux = (pt(x)[0] - pt(y)[0]) / d, uy = (pt(x)[1] - pt(y)[1]) / d;
      got = s.add(ne, [pt(x)[0] + ux * length, pt(x)[1] + uy * length]);
      s.seg(x, got);
      return true;
    }
    if (kind === "line") {
      var p = s.name(g[0]), how = g[1].replace(/\s+/g, ""), la = s.name(g[2]), lb = s.name(g[3]);
      var c = s.name(g[4]), dd = s.name(g[5]), nn = g[6];
      var need = [p, la, lb, c, dd];
      for (i = 0; i < need.length; i++) if (!P.has(need[i])) return false;
      if (s.has(nn) || la === lb || c === dd) return false;
      var dx = pt(lb)[0] - pt(la)[0], dy = pt(lb)[1] - pt(la)[1];
      if (how === "vuonggoc") { var t0 = dx; dx = -dy; dy = t0; }
      var hit = intersect(pt(p), [pt(p)[0] + dx, pt(p)[1] + dy], pt(c), pt(dd));
      if (hit === null) return false;
      got = s.add(nn, hit);
      if (got !== p) s.seg(p, got);
      extend(s, c, dd, got);
      if (got !== p && how === "songsong") {
        if (uniq([la, lb, p, got]).length === 4) s.parallel.push([[la, lb], [p, got]]);
      } else if (got !== p) {
        s.right_angles.push([p, got, c !== got ? c : dd]);
      }
      return true;
    }
    if (kind === "cut") {
      var A = s.name(g[0]), B = s.name(g[1]), C = s.name(g[2]), D = s.name(g[3]), nc = s.name(g[4]);
      var all4 = [A, B, C, D];
      for (i = 0; i < 4; i++) if (!P.has(all4[i])) return false;
      if (s.has(nc) || A === B || C === D) return false;
      var hc = intersect(pt(A), pt(B), pt(C), pt(D));
      if (hc === null) return false;
      got = s.add(nc, hc);
      s.seg(A, B);
      s.seg(C, D);
      extend(s, A, B, got);
      extend(s, C, D, got);
      return true;
    }
    return false;
  }

  /** Điểm n trên ĐƯỜNG THẲNG ab nhưng ngoài đoạn ab: kéo dài bằng nét đứt tới n. */
  function extend(s, a, b, n) {
    if (n === a || n === b) return;
    var t = foot(s.points.get(n), s.points.get(a), s.points.get(b))[1];
    if (t < -1e-9) s.seg(a, n, true);
    else if (t > 1 + 1e-9) s.seg(b, n, true);
  }

  /* ---------------------------------------------------------------- tứ giác */

  var QUAD = /(hinh\s*vuong|hinh\s*chu\s*nhat|hinh\s*binh\s*hanh|hinh\s*thoi|hinh\s*thang|tu\s*giac)(?:\s+(?:can|vuong))?\s+([A-Z])([A-Z])([A-Z])([A-Z])(?![A-Za-z])/;

  function quad(text) {
    var raw = foldKeepCase(text);
    var m = QUAD.exec(raw);
    if (!m) return null;
    var kind = m[1].replace(/\s+/g, "");
    var n = [m[2], m[3], m[4], m[5]];
    if (uniq(n).length < 4 || kind === "tugiac") return null;
    var L = lengths(text), ang = angles(text);
    function g() {
      for (var i = 0; i < arguments.length; i++) if (get(L, arguments[i])) return L[arguments[i]];
      return null;
    }
    var sideM = new RegExp("canh\\s*(?:bang|=|la)?\\s*" + NUM).exec(raw);
    var s = new Scene();
    var A = n[0], B = n[1], C = n[2], D = n[3], pts, a, b, h;
    if (kind === "hinhvuong") {
      a = or_(g(A + B, B + C, C + D, D + A), sideM ? num(sideM[1]) : 4.0);
      pts = [[0, 0], [a, 0], [a, a], [0, a]];
      s.right_angles.push([D, A, B], [A, B, C], [B, C, D], [C, D, A]);
      s.equal.push([[A, B], [B, C], [C, D], [D, A]]);
    } else if (kind === "hinhchunhat") {
      var w = or_(g(A + B, C + D), 6.0);
      h = or_(g(B + C, A + D), w * 2 / 3.0);
      var diag = g(A + C, B + D);
      if (diag && (g(A + B, C + D) || g(B + C, A + D)) && !(g(A + B, C + D) && g(B + C, A + D))) {
        var known = or_(g(A + B, C + D), g(B + C, A + D));
        if (diag <= known) return null;
        var other = Math.sqrt(diag * diag - known * known);
        if (g(A + B, C + D)) { w = known; h = other; } else { w = other; h = known; }
      }
      pts = [[0, 0], [w, 0], [w, h], [0, h]];
      s.right_angles.push([D, A, B], [A, B, C], [B, C, D], [C, D, A]);
    } else if (kind === "hinhbinhhanh" || kind === "hinhthoi") {
      a = or_(g(A + B, C + D), 6.0);
      b = or_(g(B + C, A + D), kind === "hinhthoi" ? a : a * 2 / 3.0);
      var cosT, sinT;
      if (kind === "hinhthoi") {
        b = a;
        var d1 = g(A + C), d2 = g(B + D);
        if (d1 && d2) {
          a = b = Math.hypot(d1 / 2, d2 / 2);
          var q = d1 * d1 + d2 * d2;               // góc A = 2·atan(d2/d1), tính đại số như Python
          cosT = (d1 * d1 - d2 * d2) / q;
          sinT = 2 * d1 * d2 / q;
        } else {
          cosT = Math.cos(radians(or_(get(ang, A), 60.0)));
          sinT = Math.sin(radians(or_(get(ang, A), 60.0)));
        }
      } else {
        cosT = Math.cos(radians(or_(get(ang, A), 60.0)));
        sinT = Math.sin(radians(or_(get(ang, A), 60.0)));
      }
      pts = [[0, 0], [a, 0], [a + b * cosT, b * sinT], [b * cosT, b * sinT]];
      s.parallel.push([[A, B], [D, C]], [[A, D], [B, C]]);
      if (kind === "hinhthoi") s.equal.push([[A, B], [B, C], [C, D], [D, A]]);
    } else {                                        // hình thang: AB đáy lớn dưới, CD đáy nhỏ trên
      var big = or_(g(A + B), 6.0);
      var small = or_(g(C + D), big / 2.0);
      h = /vuong\s*tai\s*[AD]\b.*\b[AD]\b|vuong\s*tai\s*A\s*va\s*D/.test(raw) ? g(A + D, B + C) : null;
      var hm = new RegExp("(?:duong\\s*cao|chieu\\s*cao)\\s*(?:bang|=|la)?\\s*" + NUM).exec(raw);
      h = or_(h, g("AH", "DH", "CK", "BK"), hm ? num(hm[1]) : null, big / 2.0);
      if (/vuong\s*tai/.test(raw)) {
        pts = [[0, 0], [big, 0], [small, h], [0, h]];
        s.right_angles.push([D, A, B], [C, D, A]);
      } else if (/\bcan\b/.test(raw)) {
        var off = (big - small) / 2.0;
        pts = [[0, 0], [big, 0], [big - off, h], [off, h]];
        s.equal.push([[A, D], [B, C]]);
      } else {
        pts = [[0, 0], [big, 0], [big * 0.75, h], [big * 0.75 - small, h]];
      }
      s.parallel.push([[A, B], [D, C]]);
    }
    for (var i = 0; i < 4; i++) s.points.set(n[i], [Number(pts[i][0]), Number(pts[i][1])]);
    s.polygons.push(n.slice());
    var P = s.points;
    function isDiag(x, y) { return sameSet(uniq([x, y]), [A, C]) || sameSet(uniq([x, y]), [B, D]); }
    // Đường chéo + giao điểm "hai đường chéo AC và BD cắt nhau tại O"
    var dw = /duong\s*cheo/.exec(raw);
    if (dw) {
      findAll(/\b([A-Z])([A-Z])\b/, raw.slice(dw.index)).forEach(function (mm) {
        if (isDiag(mm[1], mm[2])) s.seg(mm[1], mm[2]);
      });
      if (!s.segments.some(function (sg) { return isDiag(sg[0], sg[1]); })) {
        s.seg(A, C);
        if (/hai\s*duong\s*cheo|cac\s*duong\s*cheo/.test(raw)) s.seg(B, D);
      }
    }
    var cut = /cat\s*nhau\s*tai\s*([A-Z])\b/.exec(raw);
    if (cut && !P.has(cut[1])) {
      var o = intersect(P.get(A), P.get(C), P.get(B), P.get(D));
      if (o) {
        P.set(cut[1], o);
        s.seg(A, C);
        s.seg(B, D);
      }
    }
    constructions(text, s);
    return s.out();
  }

  /* ---------------------------------------------------------------- đường tròn */

  function circle(text) {
    var raw = foldKeepCase(text);
    var m = new RegExp("duong\\s*tron\\s*(?:\\(\\s*)?(?:tam\\s*)?([A-Z])\\s*(?:;|,)?\\s*(?:ban\\s*kinh|R\\s*=|r\\s*=)?\\s*" +
                       "(?:bang\\s*)?" + NUM).exec(raw);
    var center, r;
    if (!m) {
      var m2 = /duong\s*tron\s*(?:\(\s*)?(?:tam\s*)?([A-Z])\b/.exec(raw);
      if (!m2) return null;
      center = m2[1]; r = 3.0;
    } else {
      center = m[1]; r = num(m[2]);
    }
    if (!r || r <= 0) return null;
    var L = lengths(text);
    var s = new Scene(), P = s.points;
    P.set(center, [0.0, 0.0]);
    s.circles.push({center: center, r: r});
    var dk = /duong\s*kinh\s+([A-Z])([A-Z])\b/.exec(raw);
    if (dk) {
      P.set(dk[1], [-r, 0.0]);
      P.set(dk[2], [r, 0.0]);
      s.seg(dk[1], dk[2]);
    }
    var chords = findAll(/day\s*(?:cung\s*)?([A-Z])([A-Z])\b/, raw);
    for (var i = 0; i < chords.length; i++) {
      var a = chords[i][1], b = chords[i][2];
      if (P.has(a) || P.has(b)) continue;
      var ln = or_(get(L, a + b), r * 1.2);
      if (ln >= 2 * r) return null;
      var h = Math.sqrt(r * r - Math.pow(ln / 2, 2));
      P.set(a, [-ln / 2, -h]);
      P.set(b, [ln / 2, -h]);
      s.seg(a, b);
      if (new RegExp("khoang\\s*cach|\\bOH\\b|ke\\s+" + center + "H").test(raw) && !P.has("H")) {
        P.set("H", [0.0, -h]);
        s.seg(center, "H");
        s.right_angles.push([center, "H", b]);
      }
    }
    var tt = /tiep\s*tuyen\s+([A-Z])([A-Z])\s*(?:,|va)\s*([A-Z])([A-Z])/.exec(raw);
    if (tt && tt[1] === tt[3] && !P.has(tt[1])) {
      var mname = tt[1], ta = tt[2], tb = tt[4];
      var dd = or_(get(L, center + mname), get(L, mname + center), 2.0 * r);
      if (dd <= r) return null;
      P.set(mname, [0.0, -dd]);
      var t = Math.acos(r / dd), base = -Math.PI / 2;
      P.set(ta, [r * Math.cos(base - t), r * Math.sin(base - t)]);
      P.set(tb, [r * Math.cos(base + t), r * Math.sin(base + t)]);
      s.seg(mname, ta);
      s.seg(mname, tb);
      s.seg(center, ta);
      s.seg(center, tb);
      s.right_angles.push([center, ta, mname], [center, tb, mname]);
    }
    findAll(/ban\s*kinh\s+([A-Z])([A-Z])\b/, raw).forEach(function (mm) {
      if (mm[1] === center && !P.has(mm[2])) {
        P.set(mm[2], [r * Math.cos(radians(40)), r * Math.sin(radians(40))]);
        s.seg(mm[1], mm[2]);
      }
    });
    if (P.size === 1 && !s.segments.length) {
      var nm = !P.has("A") ? "A" : "M";
      P.set(nm, [r, 0.0]);
      s.seg(center, nm);                            // vẽ một bán kính cho hình có điểm bám
    }
    constructions(text, s);
    return s.out();
  }

  /* Python ném lỗi khi chia 0 / căn âm thì bộ dựng trả None; JS ra NaN/Infinity — coi như lỗi. */
  function finite(scene) {
    var ok = true;
    scene.points.forEach(function (p) { if (!isFinite(p[0]) || !isFinite(p[1])) ok = false; });
    scene.circles.forEach(function (c) { if (!isFinite(c.r)) ok = false; });
    return ok;
  }

  /** Đề -> cảnh đã dựng (định dạng cảnh nội bộ của demo_ai.js) hoặc null khi ngoài phạm vi luật. */
  function build(prompt) {
    var text = String(prompt == null ? "" : prompt);
    var builders = [triangle, quad, circle];
    for (var i = 0; i < builders.length; i++) {
      var scene = null;
      try { scene = builders[i](text); } catch (e) { scene = null; }
      if (scene && finite(scene)) return scene;
    }
    return null;
  }

  window.FigureRules = {build: build, internals: {fold: fold, foldKeepCase: foldKeepCase,
                                                  lengths: lengths, angles: angles}};
})();
