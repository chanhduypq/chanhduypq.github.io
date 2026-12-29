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

  /* Lời đề: ký hiệu quan hệ đổi thành chữ; `given` cắt ở câu hỏi (chứng minh, tính…). */
  function script(text) {
    var raw = foldKeepCase(text)
      .replace(/\u22a5|\\perp\b/g, " vuong goc voi ")
      .replace(/\u2208|\\in\b/g, " thuoc ")
      .replace(/\u2225|\/\/|\\parallel\b/g, " song song voi ")
      .replace(/\u2229/g, " cat ")
      .replace(/\\lt\b|&lt;/g, "<").replace(/\\gt\b|&gt;/g, ">");
    return raw.replace(/\s+/g, " ").replace(/\bvuong\s+goc\s+voi\s+voi\b/g, "vuong goc voi");
  }
  function given(text) {
    var raw = script(text), m = /\b(?:chung\s+minh|cmr|tinh|so\s+sanh|hoi)\b/.exec(raw);
    return m ? raw.slice(0, m.index) : raw;
  }

  /** [[XY, ZT]] nghĩa là XY < ZT. */
  function compares(text) {
    return findAll(/(?=\b([A-Z])([A-Z])\s*(<|>|(?:nho|ngan|be|lon|dai)\s+hon)\s*([A-Z])([A-Z])\b)/, given(text))
      .map(function (m) {
        var x = m[1] + m[2], y = m[4] + m[5];
        return (m[3] === "<" || /^(?:nho|ngan|be)/.test(m[3])) ? [x, y] : [y, x];
      });
  }
  function holds(cmp, size) {
    return cmp.every(function (p) { return !has(size, p[0]) || !has(size, p[1]) || size[p[0]] < size[p[1]]; });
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

  var NICE = [[6.0, 5.0, 4.5], [6.0, 4.5, 5.0], [5.0, 6.0, 4.5], [5.0, 4.5, 6.0], [4.5, 6.0, 5.0],
              [4.5, 5.0, 6.0]];
  function sideMap(names, a, b, c) {
    var A = names[0], B = names[1], C = names[2], out = {};
    out[B + C] = out[C + B] = a; out[A + C] = out[C + A] = b; out[A + B] = out[B + A] = c;
    return out;
  }
  /** Tam giác nhọn "đẹp" khi đề không đủ số đo; lấy bộ đầu tiên hợp với "AB < AC"… */
  function niceSides(names, a, b, c, cmp) {
    var first = null;
    for (var i = 0; i < NICE.length; i++) {
      var r = NICE[i];
      var scale = a ? a / r[0] : (b ? b / r[1] : (c ? c / r[2] : 5.0 / 6.0));
      var g = [a || r[0] * scale, b || r[1] * scale, c || r[2] * scale];
      first = first || g;
      if (g[0] < g[1] + g[2] && g[1] < g[0] + g[2] && g[2] < g[0] + g[1] &&
          holds(cmp, sideMap(names, g[0], g[1], g[2]))) return g;
    }
    return first;
  }

  /** [a, b, c] — cạnh đối diện đỉnh names[0], [1], [2] (apex = names[0]); null khi vô lý. */
  function triangleSides(names, kind, L, ang, cmp) {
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
      if ((b || c) && !(has(ang, B) || has(ang, C))) {
        leg = b || c;
        var oth = leg * 4 / 3.0;
        var got = b ? [Math.hypot(leg, oth), leg, oth] : [Math.hypot(leg, oth), oth, leg];
        if (!holds(cmp, sideMap(names, got[0], got[1], got[2]))) {
          oth = leg * 3 / 4.0;
          got = b ? [Math.hypot(leg, oth), leg, oth] : [Math.hypot(leg, oth), oth, leg];
        }
        return got;
      }
      var ra = or_(get(ang, B), get(ang, C));
      if (a && ra) {
        var angB = has(ang, B) ? radians(ang[B]) : radians(90 - ang[C]);
        return [a, a * Math.sin(angB), a * Math.cos(angB)];
      }
      if (ra) {
        var aB = has(ang, B) ? radians(ang[B]) : radians(90 - ang[C]);
        var hyp = b ? b / Math.sin(aB) : (c ? c / Math.cos(aB) : 5.0);
        return [hyp, hyp * Math.sin(aB), hyp * Math.cos(aB)];
      }
      if (!holds(cmp, sideMap(names, 5.0, 3.0, 4.0))) return [5.0, 4.0, 3.0];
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
    return niceSides(names, a, b, c, cmp);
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
    var sides = triangleSides(names, kind, L, ang, compares(text));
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
    constructions(text, s, letters);
    return agrees(text, s) ? s.out() : null;
  }

  function freeName(points, prefer) {
    for (var i = 0; i < prefer.length; i++) if (!points.has(prefer[i])) return prefer[i];
    return "O1";
  }

  var CEVIAN = /(duong\s*cao|trung\s*tuyen|phan\s*giac)\s+([A-Z]{2}(?:\s*(?:,|va)\s*[A-Z]{2})*)\b(?:\s+cua\s+tam\s*giac\s+([A-Z]{3})\b)?/;

  /** Đường cao / trung tuyến / phân giác `vn` của tam giác vpq. */
  function cevian(s, word, v, n, p, q) {
    var P = s.points, got;
    if (word === "duongcao") {
      var ft = foot(P.get(v), P.get(p), P.get(q)), f = ft[0], t = ft[1];
      got = s.add(n, f);
      if (got === n) {
        s.right_angles.push([v, n, dist(f, P.get(q)) > 1e-6 ? q : p]);
        if (t < 0 || t > 1) s.seg(t < 0 ? p : q, n, true);   // chân ngoài cạnh: kéo dài nét đứt
      }
    } else if (word === "trungtuyen") {
      got = s.add(n, mid(P.get(p), P.get(q)));
      if (got === n) s.equal.push([[p, n], [n, q]]);
    } else {
      var dp = dist(P.get(v), P.get(p)), dq = dist(P.get(v), P.get(q));
      var k = dp / (dp + dq), pp = P.get(p), qq = P.get(q);
      got = s.add(n, [pp[0] + k * (qq[0] - pp[0]), pp[1] + k * (qq[1] - pp[1])]);
    }
    s.seg(v, got);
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
    // Đường cao / trung tuyến / phân giác "đường cao AH", "các đường cao AD, BE, CF"
    findAll(CEVIAN, raw).forEach(function (m) {
      if (m[3] && !sameSet(uniq(m[3].split("")), tri)) return;   // "của tam giác ABD": dựng ở bước sau
      (m[2].match(/[A-Z]{2}/g) || []).forEach(function (pair) {
        var v = pair[0], n = pair[1];
        if (tri.indexOf(v) < 0 || tri.indexOf(n) >= 0 || P.has(n)) return;
        var pq = opposite(v);
        cevian(s, m[1].replace(/\s+/g, ""), v, n, pq[0], pq[1]);
      });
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
     Bản JS của `_constructions` (services/figure_rules.py): cùng bảng mẫu, cùng thứ tự, cùng phép dựng.
     Bảng STEPS chép nguyên `_STEPS` — tests/test_figure_rules_parity.py so từng mẫu. */
  var STEPS = [
    ["mid", /\b([A-Z])\s+la\s+trung\s*diem\s+(?:cua\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\b/],
    ["mid", /\btrung\s*diem\s+([A-Z])\s+(?:cua\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\b/],
    ["ext", /\btia\s+doi\s+cua\s+(?:tia\s+)?([A-Z])([A-Z])\s*,?\s*(?:ta\s+)?(?:lay|ve|chon|dung|co)?\s*(?:mot\s+)?(?:diem\s+)?([A-Z])\s+sao\s+cho\s+([A-Z])([A-Z])\s*=\s*(?:(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*[.*]?\s*)?(?:([A-Z])([A-Z])\b)?/],
    ["on", /\btren\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:ta\s+)?(?:lay|ve|chon|dung|co)?\s*(?:mot\s+)?(?:diem\s+)?([A-Z])\s+sao\s+cho\s+([A-Z])([A-Z])\s*=\s*(?:(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*[.*]?\s*)?(?:([A-Z])([A-Z])\b)?/],
    ["on2", /\b([A-Z])\s+(?:thuoc|nam\s+tren|tren)\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s+sao\s+cho\s+([A-Z])([A-Z])\s*=\s*(?:(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)\s*[.*]?\s*)?(?:([A-Z])([A-Z])\b)?/],
    ["free", /\b([A-Z])\s+(?:bat\s+k[iy]\s+)?(?:thuoc|nam\s+tren|tren|nam\s+giua)\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])(?:\s+va\s+)?([A-Z])\b/],
    ["free2", /\btren\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lay|ve|chon|co)\s+(?:mot\s+)?(?:diem\s+)?([A-Z])\b/],
    ["perp", /\b([A-Z])([A-Z])\s+vuong\s*goc\s+(?:voi\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\b/],
    ["drop", /\btu\s+(?:diem\s+)?([A-Z])\s+(?:ke|ha|ve)\s+duong\s+(?:thang\s+)?vuong\s*goc\s+(?:voi|xuong|den)?\s*(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["line", /\bqua\s+(?:diem\s+)?([A-Z])\s+(?:ta\s+)?(?:ke|ve|dung)?\s*(?:duong\s+thang\s+)?(?:[a-z]\s+)?(song\s*song|vuong\s*goc)\s+voi\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:duong\s+thang\s+nay\s+|no\s+|va\s+)?cat\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["par", /\b([A-Z])([A-Z])\s+song\s*song\s+(?:voi\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*[(,]?\s*(?:voi\s+)?([A-Z])\s+thuoc\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\b/],
    ["bis", /\bphan\s*giac\s+(?:trong\s+)?(?:cua\s+)?goc\s+([A-Z]{3}|[A-Z])\s+cat\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["tt", /\btrung\s*truc\s+(?:cua\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s+cat\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["cut", /\b([A-Z])([A-Z])\s+cat\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["cut", /\b([A-Z])([A-Z])\s*(?:,|va)\s*(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s+cat\s+nhau\s*,?\s*(?:lan\s+luot\s+)?(?:o|tai)\s+(?:diem\s+)?([A-Z])\b/],
    ["cut2", /\b([A-Z])\s+la\s+giao\s*diem\s+(?:cua\s+)?(?:hai\s+)?(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\s*(?:,|va|voi)\s*(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])\b/],
    ["sym", /\b([A-Z])\s+(?:la\s+)?(?:diem\s+)?doi\s*xung\s+(?:cua\s+|voi\s+)?([A-Z])\s+qua\s+(?:(?:doan\s+thang|doan|canh|duong\s+thang|duong\s+cao|duong\s+cheo|tia|day)\s+)?([A-Z])([A-Z])?\b/],
    ["cev", /\b(duong\s*cao|trung\s*tuyen|phan\s*giac)\s+([A-Z])([A-Z])\s+cua\s+tam\s*giac\s+([A-Z])([A-Z])([A-Z])\b/]
  ];
  var FREE_AT = 0.4;

  function constructions(text, s, tri) {
    var raw = script(text), base = [], steps = [], whole = [];
    s.points.forEach(function (_p, n) { base.push(n); });
    STEPS.forEach(function (pair) {
      findAll(pair[1], raw).forEach(function (m) {
        if (pair[0] === "cut" && whole.some(function (w) { return w[0] < m.index && m.index < w[1]; })) return;
        if (/^(?:line|bis|tt|drop)$/.test(pair[0])) whole.push([m.index, m.index + m[0].length]);
        steps.push({pos: m.index, kind: pair[0], g: m.slice(1)});
      });
    });
    steps.sort(function (x, y) {
      return x.pos - y.pos || (x.kind < y.kind ? -1 : (x.kind > y.kind ? 1 : 0));
    });
    var done = {};
    for (var round = 0; round < 12; round++) {
      if (!runSteps(s, steps, done, tri, false) && !runSteps(s, steps, done, tri, true)) break;
    }
    joinNamed(s, raw, base);
  }

  function runSteps(s, steps, done, tri, free) {
    var moved = false;
    for (var i = 0; i < steps.length; i++) {
      var st = steps[i], key = st.pos + "|" + st.kind;
      if (done[key] || (st.kind.indexOf("free") === 0) !== free) continue;
      if (construct(s, st.kind, st.g, tri)) {
        done[key] = 1;
        moved = true;
        if (free) break;
      }
    }
    return moved;
  }

  /** Đoạn ab đã nằm trọn trên một đoạn hay một cạnh có sẵn. */
  function onEdge(s, a, b) {
    var P = s.points, lines = s.segments.map(function (x) { return [x[0], x[1]]; });
    s.polygons.forEach(function (poly) {
      for (var k = 0; k < poly.length; k++) lines.push([poly[k], poly[(k + 1) % poly.length]]);
    });
    return lines.some(function (ln) {
      var p = P.get(ln[0]), q = P.get(ln[1]), size = dist(p, q);
      if (size <= 1e-12) return false;
      return [a, b].every(function (n) {
        var ft = foot(P.get(n), p, q);
        return !(dist(ft[0], P.get(n)) > 1e-6 * size || ft[1] < -1e-6 || ft[1] > 1 + 1e-6);
      });
    });
  }

  function joinNamed(s, raw, base) {
    var pairs = [];
    findAll(/\b([A-Z])([A-Z])\b/, raw).forEach(function (m) { pairs.push([m[1], m[2]]); });
    findAll(/\bnoi\s+([A-Z])\s*(?:voi|va)\s*([A-Z])\b/, raw).forEach(function (m) { pairs.push([m[1], m[2]]); });
    findAll(/\btam\s*giac\s+([A-Z])([A-Z])([A-Z])\b/, raw).forEach(function (m) {
      pairs.push([m[1], m[2]], [m[2], m[3]], [m[1], m[3]]);
    });
    pairs.forEach(function (pr) {
      var a = s.name(pr[0]), b = s.name(pr[1]);
      if (a === b || !s.points.has(a) || !s.points.has(b)) return;
      if (base.indexOf(a) >= 0 && base.indexOf(b) >= 0) return;
      if (!onEdge(s, a, b)) s.seg(a, b);
    });
  }

  function ratio(raw) {
    if (!raw) return null;
    if (raw.indexOf("/") >= 0) { var pr = raw.split("/"); return parseFloat(pr[0]) / parseFloat(pr[1]); }
    return num(raw);
  }
  /** Vế phải "= 3", "= HA", "= 2HA", "= 1/2 BC" -> độ dài; null khi chưa đủ điểm. */
  function lengthOf(s, g) {
    var k = ratio(g[0]);
    if (!g[1]) return k;
    var p = s.name(g[1]), q = s.name(g[2]);
    if (!s.points.has(p) || !s.points.has(q)) return null;
    return (k === null ? 1.0 : k) * dist(s.points.get(p), s.points.get(q));
  }

  function placeFrom(s, n, x, y, g, away) {
    var P = s.points, length = lengthOf(s, g), px = P.get(x), py = P.get(y), d = dist(px, py);
    if (!length || d <= 1e-12) return false;
    var k = away ? -length / d : length / d;
    var got = s.add(n, [px[0] + k * (py[0] - px[0]), px[1] + k * (py[1] - px[1])]);
    if (away) {
      s.seg(x, got);
    } else {
      extend(s, x, y, got);
      if (!onEdge(s, x, got)) s.seg(x, got);
    }
    if (got === n && g[1] && !g[0]) {
      var p = s.name(g[1]), q = s.name(g[2]);
      if (!sameSet(uniq([p, q]), uniq([x, n]))) s.equal.push([[p, q], [x, n]]);
    }
    return true;
  }

  function constructOn(s, kind, g) {
    var x, y, n, P = s.points;
    if (kind === "on2") { n = g[0]; x = s.name(g[1]); y = s.name(g[2]); }
    else { x = s.name(g[0]); y = s.name(g[1]); n = g[2]; }
    if (s.has(n) || !P.has(x) || !P.has(y) || x === y || (n !== g[3] && n !== g[4])) return false;
    var other = s.name(g[3] === n ? g[4] : g[3]), eq = g.slice(5, 8), t;
    if (kind === "ext") return other === x && placeFrom(s, n, x, y, eq, true);
    if (other === y) { t = x; x = y; y = t; }
    return other === x && placeFrom(s, n, x, y, eq, false);
  }

  function missing(s, names) {
    return names.some(function (n) { return !s.points.has(n); });
  }

  function constructCut(s, a, b, c, d, n) {
    var P = s.points;
    if (s.has(n) || missing(s, [a, b, c, d]) || a === b || c === d) return false;
    var hit = intersect(P.get(a), P.get(b), P.get(c), P.get(d));
    if (hit === null) return false;
    var got = s.add(n, hit);
    [[a, b], [c, d]].forEach(function (pr) {
      if (!onEdge(s, pr[0], pr[1])) s.seg(pr[0], pr[1]);
      extend(s, pr[0], pr[1], got);
    });
    return true;
  }

  function constructFoot(s, v, n, p, q) {
    var P = s.points;
    if (s.has(n) || missing(s, [v, p, q]) || p === q) return false;
    var f = foot(P.get(v), P.get(p), P.get(q))[0];
    var got = s.add(n, f);
    if (got === v) return true;
    s.seg(v, got);
    extend(s, p, q, got);
    if (got === n) s.right_angles.push([v, n, dist(f, P.get(q)) > 1e-6 ? q : p]);
    return true;
  }

  function constructThrough(s, p, vertical, a, b, c, d, n) {
    var P = s.points;
    if (s.has(n) || missing(s, [p, a, b, c, d]) || a === b || c === d) return false;
    var pa = P.get(a), pb = P.get(b), pp = P.get(p);
    var dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    if (vertical) { var t0 = dx; dx = -dy; dy = t0; }
    var hit = intersect(pp, [pp[0] + dx, pp[1] + dy], P.get(c), P.get(d));
    if (hit === null) return false;
    var got = s.add(n, hit);
    if (got !== p) s.seg(p, got);
    extend(s, c, d, got);
    if (got === p) return true;
    if (!vertical) {
      if (uniq([a, b, p, got]).length === 4) s.parallel.push([[a, b], [p, got]]);
      return true;
    }
    markRight(s, p, got, a, b);
    return true;
  }

  /** Ký hiệu góc vuông đặt ở chỗ đường mới gặp ab: tại n (nằm trên ab) hoặc tại p. */
  function markRight(s, p, got, a, b) {
    var P = s.points, pa = P.get(a), pb = P.get(b), order = [[got, p], [p, got]];
    for (var i = 0; i < 2; i++) {
      var at = P.get(order[i][0]);
      if (dist(foot(at, pa, pb)[0], at) <= 1e-6 * Math.max(1.0, dist(pa, pb))) {
        s.right_angles.push([order[i][1], order[i][0], dist(pa, at) > dist(pb, at) ? a : b]);
        return;
      }
    }
  }

  function constructBisector(s, g, tri) {
    var P = s.points, name = g[0], c = s.name(g[1]), d = s.name(g[2]), n = g[3], p, v, q;
    if (name.length === 3) {
      p = s.name(name[0]); v = s.name(name[1]); q = s.name(name[2]);
    } else if (tri && tri.indexOf(name) >= 0) {
      v = name;
      var rest = tri.filter(function (x) { return x !== v; });
      p = rest[0]; q = rest[1];
    } else {
      return false;
    }
    if (s.has(n) || missing(s, [p, v, q, c, d]) || c === d || uniq([p, v, q]).length < 3) return false;
    var pv = P.get(v), pp = P.get(p), pq = P.get(q), dp = dist(pv, pp), dq = dist(pv, pq);
    var way = [pv[0] + (pp[0] - pv[0]) / dp + (pq[0] - pv[0]) / dq,
               pv[1] + (pp[1] - pv[1]) / dp + (pq[1] - pv[1]) / dq];
    var hit = intersect(pv, way, P.get(c), P.get(d));
    if (hit === null) return false;
    var got = s.add(n, hit);
    s.seg(v, got);
    extend(s, c, d, got);
    return true;
  }

  function constructPerpBisector(s, a, b, c, d, n) {
    var P = s.points;
    if (s.has(n) || missing(s, [a, b, c, d]) || a === b || c === d) return false;
    var pa = P.get(a), pb = P.get(b), m = mid(pa, pb);
    var hit = intersect(m, [m[0] - (pb[1] - pa[1]), m[1] + (pb[0] - pa[0])], P.get(c), P.get(d));
    if (hit === null) return false;
    var got = s.add(n, hit);
    extend(s, c, d, got);
    s.equal.push([[got, a], [got, b]]);
    [a, b].forEach(function (end) { if (!onEdge(s, got, end)) s.seg(got, end); });
    return true;
  }

  function constructMirror(s, n, a, p, q) {
    var P = s.points;
    if (s.has(n) || !P.has(a) || !P.has(p) || (q && (!P.has(q) || p === q))) return false;
    var pa = P.get(a), c = q ? foot(pa, P.get(p), P.get(q))[0] : P.get(p);
    if (dist(c, pa) <= 1e-9) return false;
    var got = s.add(n, [2 * c[0] - pa[0], 2 * c[1] - pa[1]]);
    s.seg(a, got);
    if (!q && got === n) s.equal.push([[a, p], [p, n]]);
    return true;
  }

  function constructMid(s, n, a, b) {
    var P = s.points;
    if (a === b) return false;
    if (s.has(n)) {                                // "H là trung điểm của AD": biết H, A thì ra D
      var m = s.name(n), pick = P.has(a) && !s.has(b) ? [a, b] : [b, a];
      return P.has(pick[0]) && !s.has(pick[1]) && pick[0] !== m && constructMirror(s, pick[1], pick[0], m, null);
    }
    if (!P.has(a) || !P.has(b)) return false;
    var got = s.add(n, mid(P.get(a), P.get(b)));
    if (!onEdge(s, a, b)) s.seg(a, b);
    if (got === n) s.equal.push([[a, n], [n, b]]);
    return true;
  }

  function constructFree(s, n, a, b) {
    var P = s.points;
    if (s.has(n) || !P.has(a) || !P.has(b) || a === b) return false;
    var pa = P.get(a), pb = P.get(b);
    s.add(n, [pa[0] + FREE_AT * (pb[0] - pa[0]), pa[1] + FREE_AT * (pb[1] - pa[1])]);
    if (!onEdge(s, a, b)) s.seg(a, b);
    return true;
  }

  function construct(s, kind, g, tri) {
    if (kind === "ext" || kind === "on" || kind === "on2") return constructOn(s, kind, g);
    if (kind === "bis") return constructBisector(s, g, tri);
    var n = g.map(function (x) { return x ? s.name(x) : x; });
    if (kind === "cev") {
      var abc = n.slice(3, 6);
      if (s.has(g[2]) || abc.indexOf(g[1]) < 0 || missing(s, abc) || uniq(abc).length < 3) return false;
      var rest = abc.filter(function (x) { return x !== g[1]; });
      cevian(s, g[0].replace(/\s+/g, ""), g[1], g[2], rest[0], rest[1]);
      return true;
    }
    if (kind === "line") {
      return constructThrough(s, n[0], g[1].replace(/\s+/g, "") === "vuonggoc", n[2], n[3], n[4], n[5], g[6]);
    }
    if (kind === "par") return g[1] === g[4] && constructThrough(s, n[0], false, n[2], n[3], n[5], n[6], g[1]);
    if (kind === "mid") return constructMid(s, g[0], n[1], n[2]);
    if (kind === "free") return constructFree(s, g[0], n[1], n[2]);
    if (kind === "free2") return constructFree(s, g[2], n[0], n[1]);
    if (kind === "perp") {
      if (s.has(g[1]) && !s.has(g[0])) return constructFoot(s, n[1], g[0], n[2], n[3]);
      return constructFoot(s, n[0], g[1], n[2], n[3]);
    }
    if (kind === "drop") return constructFoot(s, n[0], g[3], n[1], n[2]);
    if (kind === "tt") return constructPerpBisector(s, n[0], n[1], n[2], n[3], g[4]);
    if (kind === "sym") return constructMirror(s, g[0], n[1], n[2], n[3]);
    if (kind === "cut2") return constructCut(s, n[1], n[2], n[3], n[4], g[0]);
    return constructCut(s, n[0], n[1], n[2], n[3], g[4]);
  }

  /** Hình dựng xong có đúng mọi "XY = ZT", "XY < ZT" mà ĐỀ CHO không. */
  function agrees(text, s) {
    var P = s.points;
    function size(pair) {
      var a = s.name(pair[0]), b = s.name(pair[1]);
      return P.has(a) && P.has(b) && a !== b ? dist(P.get(a), P.get(b)) : null;
    }
    var same = findAll(/(?=\b([A-Z])([A-Z])\s*=\s*([A-Z])([A-Z])\b)/, given(text)).every(function (m) {
      var x = size(m[1] + m[2]), y = size(m[3] + m[4]);
      return x === null || y === null || Math.abs(x - y) <= 1e-6 * Math.max(x, y);
    });
    return same && compares(text).every(function (p) {
      var x = size(p[0]), y = size(p[1]);
      return x === null || y === null || x < y;
    });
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
      var rs = {}; rs[A + B] = rs[C + D] = w; rs[B + C] = rs[A + D] = h;
      if (!holds(compares(text), rs) && !g(B + C, A + D)) h = w * 3 / 2.0;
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
    return agrees(text, s) ? s.out() : null;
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
    return agrees(text, s) ? s.out() : null;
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

  window.FigureRules = {build: build, internals: {STEPS: STEPS, fold: fold, foldKeepCase: foldKeepCase,
                                                  lengths: lengths, angles: angles}};
})();
