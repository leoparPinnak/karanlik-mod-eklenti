/*
 * DKColors — Akıllı ve Hassas Renk Dönüştürme Motoru.
 *
 * PRENSİPLER:
 * 1. SADECE VE SADECE OPAK BEYAZ VE AÇIK NÖTR ZEMİNLER (#fff, #fafafa, #f5f5f5, #f0f2f5 vb.) KOYULAŞTIRILIR.
 * 2. Yarı saydam elemanlara (alpha < 0.7) ASLA dokunulmaz (kararma/gölge etkisi yaratmaz).
 * 3. Renkli zeminler (turuncu, mavi, mor, kırmızı, yeşil, sarı vb.) ASLA DEĞİŞTİRİLMEZ.
 * 4. Zaten koyu zeminler ASLA DEĞİŞTİRİLMEZ.
 * 5. Metinlerde siyah ve koyu/orta gri metinler açık renge çevrilir; renkli metinler ve linkler KORUNUR.
 */
var DKColors = (function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function num(tok, max) {
    tok = tok.trim();
    if (tok.endsWith('%')) return parseFloat(tok) / 100;
    var v = parseFloat(tok);
    return max === 255 ? v / 255 : v;
  }

  function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

  function rgbToHsl(c) {
    var r = c.r, g = c.g, b = c.b;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2, s = 0, h = 0;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h, s: s, l: l };
  }

  function parse(str) {
    if (!str || typeof str !== 'string') return null;
    str = str.trim().toLowerCase();
    if (str === 'none' || str === 'currentcolor' || str === 'transparent') return null;
    var m;

    if (str[0] === '#') {
      var hx = str.slice(1);
      if (hx.length === 3 || hx.length === 4) hx = hx.split('').map(function (c) { return c + c; }).join('');
      if (hx.length !== 6 && hx.length !== 8) return null;
      return {
        r: parseInt(hx.slice(0, 2), 16) / 255,
        g: parseInt(hx.slice(2, 4), 16) / 255,
        b: parseInt(hx.slice(4, 6), 16) / 255,
        a: hx.length === 8 ? parseInt(hx.slice(6, 8), 16) / 255 : 1
      };
    }

    m = /^rgba?\(([^)]+)\)$/.exec(str);
    if (m) {
      var t = m[1].split(/[,\s/]+/).filter(Boolean);
      if (t.length < 3) return null;
      var a = t.length > 3 ? num(t[3]) : 1;
      return {
        r: num(t[0], 255), g: num(t[1], 255), b: num(t[2], 255),
        a: a
      };
    }

    m = /^hsla?\(([^)]+)\)$/.exec(str);
    if (m) {
      var ht = m[1].split(/[,\s/]+/).filter(Boolean);
      if (ht.length < 3) return null;
      var h = (parseFloat(ht[0]) / 360) % 1;
      var s = num(ht[1]);
      var l = num(ht[2]);
      var r, g, b;
      if (s === 0) { r = g = b = l; }
      else {
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        function hue(t) {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1/6) return p + (q - p) * 6 * t;
          if (t < 1/2) return q;
          if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
          return p;
        }
        r = hue(h + 1/3); g = hue(h); b = hue(h - 1/3);
      }
      return { r: r, g: g, b: b, a: ht.length > 3 ? num(ht[3]) : 1 };
    }

    m = /^oklch\(([^)]+)\)$/.exec(str);
    if (m) {
      var ot = m[1].split(/[,\s/]+/).filter(Boolean);
      if (ot.length < 3) return null;
      var L = num(ot[0]), C_ = num(ot[1]), H = parseFloat(ot[2]) * Math.PI / 180;
      var a_ = C_ * Math.cos(H), b_ = C_ * Math.sin(H);
      var l_ = L + 0.3963377774 * a_ + 0.2158037573 * b_;
      var m_ = L - 0.1055613458 * a_ - 0.0638541728 * b_;
      var s_ = L - 0.0894841775 * a_ - 1.2914855480 * b_;
      var l_3 = l_ * l_ * l_, m_3 = m_ * m_ * m_, s_3 = s_ * s_ * s_;
      var r_ = +4.0767416621 * l_3 - 3.3077115913 * m_3 + 0.2309699292 * s_3;
      var g_ = -1.2684380046 * l_3 + 2.6097574011 * m_3 - 0.3413193965 * s_3;
      var bl_ = -0.0041960863 * l_3 - 0.7034186147 * m_3 + 1.7076147010 * s_3;
      function gam(v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
      return {
        r: clamp(gam(clamp(r_, 0, 1)), 0, 1),
        g: clamp(gam(clamp(g_, 0, 1)), 0, 1),
        b: clamp(gam(clamp(bl_, 0, 1)), 0, 1),
        a: ot.length > 3 ? num(ot[3]) : 1
      };
    }
    return null;
  }

  function toCss(c) {
    var r = Math.round(clamp(c.r, 0, 1) * 255);
    var g = Math.round(clamp(c.g, 0, 1) * 255);
    var b = Math.round(clamp(c.b, 0, 1) * 255);
    var a = c.a === undefined ? 1 : c.a;
    return a >= 1 ? 'rgb(' + r + ', ' + g + ', ' + b + ')'
      : 'rgba(' + r + ', ' + g + ', ' + b + ', ' + (Math.round(a * 1000) / 1000) + ')';
  }

  function relLum(c) {
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  /* =========================================================================
   * HASSAS TESTLER
   *
   * RENKLİLİK ÖLÇÜSÜ = CHROMA (max - min kanal farkı).
   *
   * NEDEN HSL DOYGUNLUĞU DEĞİL: HSL'nin S değeri çok açık renklerde PATLAR ve
   * güvenilmez olur — `#f0f8ff` (aliceblue) S=1.0, `#f6f6ef` (Hacker News kırık
   * beyazı) S=0.286 çıkar. Bu yüzden HN'in TÜM sayfayı kaplayan krem tablosu
   * "renkli" sanılıp karartılmadı ve sayfa bembeyaz kaldı.
   * Chroma'da aynı renkler 0.059 ve 0.028 verir → açıkça nötr.
   * ========================================================================= */

  function chroma(c) {
    return Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  }

  // YALNIZCA OPAK, AÇIK VE NÖTR (renksiz) ZEMİNLER
  function isWhiteShade(c) {
    if (c.a !== undefined && c.a < 0.70) return false;

    var L = rgbToHsl(c).l;
    if (L < 0.78) return false;

    var ch = chroma(c);
    if (L >= 0.94) return ch <= 0.12; // saf beyaz, kırık beyaz (#f6f6ef), fildişi
    if (L >= 0.86) return ch <= 0.08; // açık gri (#e0e0e0, #f0f2f5)
    return ch <= 0.05;                // 0.78-0.86 arası sadece nötr gri
  }

  // SİYAH VE KOYU/ORTA GRİ METİNLER (#000, #333, #536471, #71767b vb.)
  function isDarkNeutral(c) {
    if (c.a !== undefined && c.a < 0.50) return false;
    // L <= 0.50 ile Twitter ikincil gri metinleri (#536471, #71767b) ve tüm koyu metinler kapsanır
    return rgbToHsl(c).l <= 0.50 && chroma(c) <= 0.18;
  }

  // YALNIZCA AÇIK NÖTR KENARLIKLAR
  function isLightBorder(c) {
    if (c.a !== undefined && c.a < 0.50) return false;
    return rgbToHsl(c).l >= 0.72 && chroma(c) <= 0.12;
  }

  /* =========================================================================
   * DÖNÜŞÜMLER
   * ========================================================================= */

  function darkenBg(c) {
    if (!isWhiteShade(c)) return null;
    return {
      r: 0.094,
      g: 0.102,
      b: 0.125,
      a: c.a
    };
  }

  function lightenFg(c) {
    if (!isDarkNeutral(c)) return null;
    return {
      r: 0.94,
      g: 0.95,
      b: 0.96,
      a: c.a
    };
  }

  function softenBorder(c) {
    if (!isLightBorder(c)) return null;
    return {
      r: 0.20,
      g: 0.22,
      b: 0.26,
      a: c.a
    };
  }

  var cache = new Map();
  function transform(str, kind) {
    if (!str || typeof str !== 'string') return null;
    var key = str + '|' + kind;
    if (cache.has(key)) return cache.get(key);

    var c = parse(str);
    var out = null;
    if (c) {
      if (kind === 'bg') out = darkenBg(c);
      else if (kind === 'fg') out = lightenFg(c);
      else if (kind === 'border') out = softenBorder(c);
    }
    var css = out ? toCss(out) : null;
    if (cache.size > 20000) cache.clear();
    cache.set(key, css);
    return css;
  }

  var TOKEN_RE = /(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\))/gi;
  function transformValue(val, kind) {
    if (!val || val.indexOf('(') === -1) return null;
    var changed = false;
    var out = val.replace(TOKEN_RE, function (tok) {
      var t = transform(tok, kind);
      if (t) { changed = true; return t; }
      return tok;
    });
    return changed ? out : null;
  }

  /* =========================================================================
   * KONTRAST MATEMATİĞİ (WCAG 2.1 bağıl parlaklık)
   * ========================================================================= */

  function contrast(a, b) {
    var la = relLum(a), lb = relLum(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function hslToRgb(h, s, l) {
    if (s === 0) return { r: l, g: l, b: l, a: 1 };
    function hue(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    return { r: hue(p, q, h + 1 / 3), g: hue(p, q, h), b: hue(p, q, h - 1 / 3), a: 1 };
  }

  /* =========================================================================
   * KONTRAST GARANTİSİ (MOTORUN EN ÖNEMLİ KURALI)
   *
   * "Renkli metni koru" tek başına yetmez: koyu zemin üstünde kalan koyu/renkli
   * metin (örn. saf mavi link rgb(0,0,238)) okunamaz hale gelir — Wikipedia
   * denetiminde 365 element bu yüzden okunamaz kalmıştı.
   *
   * Bu fonksiyon metnin TONUNU (hue) ve DOYGUNLUĞUNU korur, yalnızca AÇIKLIĞINI
   * hedef kontrast sağlanana kadar kaydırır. Marka kimliği bozulmaz (mavi link
   * yine mavidir) ama okunabilirlik garanti edilir.
   *   hedef 4.5 -> normal metin (WCAG AA)
   *   hedef 6.0 -> buton/CTA metni (daha belirgin)
   * ========================================================================= */
  function ensureContrast(fg, bg, target) {
    if (!fg || !bg) return null;
    target = target || 4.5;

    // YARI SAYDAM METİN: görünen renk, metin ile zeminin harmanıdır.
    // Kontrast bu GÖRÜNEN renge göre hesaplanmalıdır — aksi halde rgba(0,0,0,0.75)
    // koyu zeminde "siyah" sayılır ama gerçekte neredeyse zemine karışır ve okunmaz
    // (Bing "Rewards" ölçümünde kontrast 1.21 çıkmıştı).
    var alpha = fg.a === undefined ? 1 : fg.a;
    var effFg = alpha < 1 ? {
      r: fg.r * alpha + bg.r * (1 - alpha),
      g: fg.g * alpha + bg.g * (1 - alpha),
      b: fg.b * alpha + bg.b * (1 - alpha),
      a: 1
    } : fg;

    if (contrast(effFg, bg) >= target) return null; // zaten okunur -> DOKUNMA

    var hsl = rgbToHsl(effFg);
    var goLighter = relLum(bg) < 0.42; // koyu zemin -> metni aç, açık zemin -> koyulaştır
    var step = goLighter ? 0.03 : -0.03;
    var l = hsl.l;

    for (var i = 0; i < 40; i++) {
      l = clamp(l + step, 0, 1);
      var cand = hslToRgb(hsl.h, hsl.s, l);
      cand.a = 1; // okunabilirlik için opak yazılır (yarı saydam metin zeminde kaybolur)
      if (contrast(cand, bg) >= target) return cand;
      if (l <= 0 || l >= 1) break;
    }

    // Hedefe ulaşılamadıysa (aşırı düşük doygunluk vb.) uç değeri dene
    var extreme = goLighter
      ? { r: 0.96, g: 0.97, b: 0.98, a: 1 }
      : { r: 0.06, g: 0.06, b: 0.08, a: 1 };
    return contrast(extreme, bg) > contrast(effFg, bg) ? extreme : null;
  }

  return {
    parse: parse, toCss: toCss, relLum: relLum, contrast: contrast,
    transform: transform, transformValue: transformValue,
    rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, clamp: clamp,
    isWhiteShade: isWhiteShade, isDarkNeutral: isDarkNeutral, isLightBorder: isLightBorder,
    chroma: chroma,
    darkenBg: darkenBg, lightenFg: lightenFg, softenBorder: softenBorder,
    ensureContrast: ensureContrast
  };
})();
