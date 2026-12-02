/*
 * DKEngine — Akıllı ve Hassas Karanlık Mod & Bağımsız Parlaklık Motoru.
 *
 * MİMARİ İLKELER:
 * 1. GÖRSELLER VE VİDEOLAR KESİNLİKLE KAPSAM DIŞIDIR:
 *    - img, video, picture, canvas, svg elemanlarına ASLA filtre, zemin veya stil müdahalesi yapılmaz.
 *    - Bir görsel veya video barındıran konteynerlerin arka planına DOKUNULMAZ (Şeffaf PNG'lerin içindeki yazılar bozulmaz).
 *    - background-image (fotoğraf/resim) taşıyan elemanlara filtre veya maske uygulanmaz.
 * 2. PARLAKLIK (DIM): Karanlık moddan %100 bağımsızdır. Karanlık mod kapalı olsa bile çalışır.
 *    0 = sıfır müdahale, sayfanın %100 normal parlaklığı demektir.
 * 3. KARANLIK MOD (HASSAS):
 *    - SADECE opak beyaz ve açık gri metin bloklarının zeminleri (#fff, #fafafa vb.) koyulaştırılır.
 *    - Renkli zeminler (turuncu, mor, mavi, kırmızı vb.) ve koyu zeminler ASLA değiştirilmez.
 *    - Metinlerde SADECE siyah ve koyu gri metinler açık renge çevrilir; renkli metinler KORUNUR.
 */
var DKEngine = (function () {
  'use strict';
  var C = DKColors;

  var STYLE_ID = 'dk-engine-style';
  var DIM_ID = 'dk-dim-overlay';
  var MARK = 'dk-applied';

  var currentCfg = null;
  var appliedStyles = new Map(); // Element -> Map<prop, {value, priority}>
  var activeObservers = [];
  var walkQueue = new Set();
  var walkScheduled = false;
  var isDarkActive = false;

  /* =========================================================================
   * YAPILANDIRMA
   * ========================================================================= */

  var DEFAULTS = {
    // VARSAYILANLAR KAPALI: ayar belirtilmezse motor hiçbir şey yapmaz.
    darkEnabled: false,
    dim: 0,
    schedule: { enabled: false, from: '22:00', to: '07:00' }
  };

  function normalize(c) {
    c = c || {};
    var s = c.schedule || DEFAULTS.schedule;
    var dVal = Number(c.dim);
    if (isNaN(dVal) || dVal < 0) dVal = 0;
    if (dVal > 85) dVal = 85;

    return {
      // Yalnızca AÇIKÇA true verilirse çalışır (varsayılan kapalı)
      darkEnabled: c.darkEnabled === true || c.enabled === true,
      dim: dVal,
      schedule: {
        enabled: !!s.enabled,
        from: s.from || '22:00',
        to: s.to || '07:00'
      }
    };
  }

  function inScheduleWindow(sch) {
    if (!sch.enabled) return false;
    var now = new Date();
    var cur = now.getHours() * 60 + now.getMinutes();
    function toMin(t) { var p = String(t || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
    var f = toMin(sch.from), t = toMin(sch.to);
    if (f === t) return false;
    return f < t ? (cur >= f && cur < t) : (cur >= f || cur < t);
  }

  /* =========================================================================
   * 1. PARLAKLIK MOTORU (Tamamen Bağımsız)
   * 0 = Sıfır müdahale, katman tamamen yok edilir.
   * >0 = Sayfa üzerine siyah transparan katman konur; SPA/hydration silerse geri eklenir.
   * ========================================================================= */

  var dimObserver = null;
  var activeDimValue = 0;

  function renderDimEl(dimValue) {
    var root = document.documentElement;
    if (!root) return;
    var el = document.getElementById(DIM_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = DIM_ID;
      el.className = 'dk-own';
      el.setAttribute('aria-hidden', 'true');
      root.appendChild(el);
    }
    el.style.cssText = [
      'display: block !important;',
      'visibility: visible !important;',
      'opacity: 1 !important;',
      'position: fixed !important;',
      'top: 0 !important;',
      'left: 0 !important;',
      'right: 0 !important;',
      'bottom: 0 !important;',
      'inset: 0 !important;',
      'width: 100vw !important;',
      'height: 100vh !important;',
      'margin: 0 !important;',
      'padding: 0 !important;',
      'border: 0 !important;',
      'transform: none !important;',
      'z-index: 2147483647 !important;',
      'pointer-events: none !important;',
      'background: rgba(0, 0, 0, ' + (dimValue / 100) + ') !important;'
    ].join(' ');
  }

  function applyDim(dimValue) {
    if (window !== window.top) return;
    activeDimValue = (!dimValue || dimValue <= 0) ? 0 : dimValue;

    if (activeDimValue <= 0) {
      if (dimObserver) {
        try { dimObserver.disconnect(); } catch (e) {}
        dimObserver = null;
      }
      var el = document.getElementById(DIM_ID);
      if (el) el.remove();
      return;
    }

    renderDimEl(activeDimValue);

    if (!dimObserver && document.documentElement) {
      dimObserver = new MutationObserver(function () {
        if (activeDimValue > 0 && !document.getElementById(DIM_ID)) {
          renderDimEl(activeDimValue);
        }
      });
      dimObserver.observe(document.documentElement, { childList: true });
    }
  }

  /* =========================================================================
   * 2. BAZ STİLLER (Sadece Karanlık Mod Açıkken)
   * ========================================================================= */

  function ensureBaseStyle() {
    var el = document.getElementById(STYLE_ID);
    if (el) return el;
    el = document.createElement('style');
    el.id = STYLE_ID;
    el.className = 'dk-own';
    el.textContent = [
      'html { color-scheme: dark !important; }',
      '::selection { background: rgba(80, 120, 190, 0.45) !important; color: #fff !important; }',
      '* { scrollbar-color: #4a4e58 #16181d !important; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(el);
    return el;
  }

  /* =========================================================================
   * GÖRSEL VE VİDEO ELEMANLARI (ASLA DOKUNULMAZ, TAM MUAFİYET)
   * ========================================================================= */

  // Not: CANVAS listede DEĞİL — canvas'lar yalnızca "ekranı kaplayan beyaz zemin" ise
  // özel olarak ele alınır (aşağıdaki handleCanvasBackground), diğer türlü dokunulmaz.
  var STRICT_MEDIA_TAGS = {
    IMG: 1, VIDEO: 1, PICTURE: 1, SVG: 1, AUDIO: 1,
    EMBED: 1, OBJECT: 1, SCRIPT: 1, STYLE: 1, LINK: 1, META: 1,
    NOSCRIPT: 1, TITLE: 1, BASE: 1, HEAD: 1
  };

  /* =========================================================================
   * ZEMİN CANVAS'LARI (Antigravity gibi WebGL ile beyaz tuval çizen sayfalar)
   * Yalnızca ekranı kaplayan ve BEYAZ çizen canvas'lar ters çevrilir;
   * küçük canvas'lar (grafik, harita, çizim) tamamen korunur.
   * ========================================================================= */

  function handleCanvasBackground(el, cs) {
    var r;
    try { r = el.getBoundingClientRect(); } catch (e) { return; }
    var vw = window.innerWidth || 1, vh = window.innerHeight || 1;

    // Yalnızca ekranı kaplayan büyük zemin canvas'ları
    if (r.width < vw * 0.75 || r.height < vh * 0.6) return;

    // Zaten işlenmiş mi? (kendi filtremizi tekrar yazmayalım)
    if (cs.filter && cs.filter.indexOf('invert') !== -1) return;

    // Merkez pikselini oku: opak beyaz mı? (WebGL tuvali)
    try {
      var probe = document.createElement('canvas');
      probe.width = 1; probe.height = 1;
      var pctx = probe.getContext('2d');
      var sx = Math.max(0, Math.floor((el.width || r.width) / 2));
      var sy = Math.max(0, Math.floor((el.height || r.height) / 2));
      pctx.drawImage(el, sx, sy, 1, 1, 0, 0, 1, 1);
      var p = pctx.getImageData(0, 0, 1, 1).data;
      var lum = (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255;
      if (lum >= 0.75 && p[3] > 100) {
        // Beyaz tuval -> koyu zemine çevir (3D sahne renkleri korunur, hue düzeltilir)
        recordInline(el, 'filter', 'invert(1) hue-rotate(180deg)');
      }
    } catch (e) {
      // WebGL buffer'ı okunamıyorsa (tainted / preserveDrawingBuffer kapalı) dokunma
    }
  }

  /* =========================================================================
   * ELEMENT STİL İŞLEMLERİ (Geri Alınabilir + İDEMPOTENT)
   *
   * recordInline IDEMPOTENT'tir: aynı değer zaten yazılıysa TEKRAR YAZMAZ.
   * Bu iki şeyi mümkün kılar:
   *   1) MutationObserver, işaretlediğimiz elementlerdeki değişiklikleri körü körüne
   *      yok saymak zorunda kalmaz. (Eskiden yok sayıyordu ve sayfa stilimizi silip
   *      yeniden render ettiğinde element karanlık modsuz kalıyordu — Bing'in
   *      "Rewards" rozeti tam bu yüzden okunamaz kalmıştı.)
   *   2) Kendi yazdığımız değişiklik yeni bir mutation üretmez → sonsuz döngü olmaz.
   * ========================================================================= */

  function normCss(v) { return String(v || '').replace(/\s+/g, '').toLowerCase(); }

  function recordInline(el, prop, value) {
    var m = appliedStyles.get(el);
    if (!m) {
      m = new Map();
      appliedStyles.set(el, m);
    }
    var rec = m.get(prop);
    if (!rec) {
      // İLK yazım: sayfanın ORİJİNAL değerini sakla (geri almak için)
      rec = {
        value: el.style.getPropertyValue(prop),
        priority: el.style.getPropertyPriority(prop),
        written: null
      };
      m.set(prop, rec);
    }
    // Değer hem bizim yazdığımız gibi hem de DOM'da hâlâ duruyorsa: yazma.
    // (Sayfa stilimizi ezmişse eşleşme bozulur ve yeniden yazarız.)
    if (rec.written !== null &&
        normCss(rec.written) === normCss(value) &&
        normCss(el.style.getPropertyValue(prop)) === normCss(value)) {
      return;
    }
    rec.written = value;
    el.style.setProperty(prop, value, 'important');
    el.classList.add(MARK);
  }

  /* =========================================================================
   * ETKİN ARKA PLAN ÇÖZÜCÜ
   *
   * Metnin gerçekte hangi renk ÜZERİNDE durduğunu bulmak şarttır: element
   * şeffafsa atalarına tırmanılır, yarı saydam zeminler alttakiyle harmanlanır.
   * Motor yukarıdan aşağı yürüdüğü için atalar bu noktada ÇOKTAN işlenmiştir —
   * yani koyulaştırılmış güncel zemin okunur.
   * ========================================================================= */

  var bgCache = new WeakMap();

  /* Ata erişimi GÖLGE DOM SINIRINI da geçer.
     Normalde `el.parentElement` shadow root'ta null döner ve zincir kopar; bu da
     gölge DOM içindeki metnin zeminini yanlış (belge kökü) hesaplatıp okunabilirliği
     bozardı. `getRootNode().host` ile bir üst ağaca atlanır. */
  function parentOfEl(el) {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    try {
      var root = el.getRootNode ? el.getRootNode() : null;
      if (root && root.host) return root.host;
    } catch (e) {}
    return null;
  }

  function effectiveBgOf(el) {
    if (!el || el.nodeType !== 1) return null;
    var hit = bgCache.get(el);
    if (hit) return hit;

    var cur = el, depth = 0, result = null;
    while (cur && cur.nodeType === 1 && depth < 50) {
      var c = null;
      try { c = C.parse(getComputedStyle(cur).backgroundColor); } catch (e) { c = null; }
      if (c && c.a >= 0.9) { result = c; break; }
      if (c && c.a > 0.05) {
        var pb = effectiveBgOf(parentOfEl(cur)) || { r: 1, g: 1, b: 1, a: 1 };
        result = {
          r: c.r * c.a + pb.r * (1 - c.a),
          g: c.g * c.a + pb.g * (1 - c.a),
          b: c.b * c.a + pb.b * (1 - c.a),
          a: 1
        };
        break;
      }
      cur = parentOfEl(cur); depth++;
    }

    if (!result) {
      // tamamen şeffaf zincir: kök zemin (motor koyulaştırdıysa o) ya da tarayıcı beyazı
      var rootC = null;
      try { rootC = C.parse(getComputedStyle(document.body || document.documentElement).backgroundColor); } catch (e) {}
      result = (rootC && rootC.a >= 0.5) ? rootC : { r: 1, g: 1, b: 1, a: 1 };
    }
    bgCache.set(el, result);
    return result;
  }

  /* =========================================================================
   * HASSAS ELEMENT İŞLEME (SADECE BEYAZ VE AÇIK NÖTR TONLAR)
   * ========================================================================= */

  function processElement(el, phase) {
    if (!el || el.nodeType !== 1 || !el.tagName) return;
    if (el.closest && el.closest('.dk-own')) return;

    // phase verilmezse iki faz da uygulanır (geriye dönük uyumluluk / tek çağrı)
    var doBg = !phase || phase === 'bg';
    var doFg = !phase || phase === 'fg';

    // GÖRSEL, VİDEO, PICTURE, SVG, canvas(özel işlenir), script, style vb.
    // → HİÇBİR KOŞULDA DOKUNULMAZ. Görsel muafiyeti mutlaktır.
    if (STRICT_MEDIA_TAGS[el.tagName] === 1) return;

    var cs;
    try { cs = getComputedStyle(el); } catch (e) { return; }
    if (cs.display === 'none' || cs.visibility === 'hidden') return;

    // Shadow DOM keşfi (her fazda zararsız — kök zaten bir kez kuyruğa girer)
    if (el.shadowRoot) observeAndQueueRoot(el.shadowRoot);

    /* ---------------- FAZ A: ZEMİNLER ---------------- */

    // 0. CANVAS: yalnızca ekranı kaplayan BEYAZ zemin canvas'ları (Antigravity tipi 3D arka planlar)
    if (el.tagName === 'CANVAS') {
      if (doBg) handleCanvasBackground(el, cs);
      return;
    }

    if (doBg) {
      var isRoot = (el === document.body || el === document.documentElement);

      // 1. KÖK ZEMİN (html / body):
      //    Kök zemin şeffafsa tarayıcı VARSAYILAN BEYAZ tuvali çizer. getComputedStyle
      //    şeffaflığı 'rgba(0, 0, 0, 0)' string'i ile döndürür ('transparent' DEĞİL!),
      //    bu yüzden tespit ALFA üzerinden yapılır. Şeffaf veya açık kök zemin koyulaştırılır.
      if (isRoot) {
        var parsedRoot = C.parse(cs.backgroundColor);
        var rootTransparent = !parsedRoot || parsedRoot.a < 0.70;
        var rootIsLight = !!parsedRoot && (function () {
          var h = C.rgbToHsl(parsedRoot);
          return h.l >= 0.72 && h.s <= 0.30;
        })();
        if (rootTransparent || rootIsLight) {
          recordInline(el, 'background-color', '#16171b');
        }
      } else {
        // 2. DİĞER ELEMANLAR: SADECE opak beyaz ve açık gri zeminler (#fff, #fafafa vb.)
        var parsedBg = C.parse(cs.backgroundColor);
        if (parsedBg && parsedBg.a >= 0.70 && C.isWhiteShade(parsedBg)) {
          var darkBg = C.darkenBg(parsedBg);
          if (darkBg) {
            recordInline(el, 'background-color', C.toCss(darkBg));
          }
        }
      }

      // 3. ARKA PLAN RESİMLERİ: dokular ve gradyanlar
      var bgi = cs.backgroundImage;
      if (bgi && bgi !== 'none') {
        if (bgi.indexOf('url(') !== -1) {
          // (a) Beyaz zemin DOKULARI (z2u history-bg.jpg, texture, pattern vb.) -> kaldır
          if (/-bg\.(jpg|png|webp|svg)|bg\d*\.(jpg|png|webp|svg)|\/bg\/|texture|pattern/i.test(bgi)) {
            recordInline(el, 'background-image', 'none');
            recordInline(el, 'background-color', '#181a20');
          }
        } else if (bgi.indexOf('gradient') !== -1) {
          // (b) GRADYANLAR: yalnızca beyaz/açık renk durakları koyulaştırılır.
          //     Örn. e-Devlet body'sindeki linear-gradient(140deg, #fff, #e8eaeb) sayfa
          //     zeminini bembeyaz bırakıyordu; background-color koyu olsa bile gradyan
          //     üstte çizildiği için görünen beyaz kalıyordu. Renkli (marka) gradyanlar korunur.
          var transformedGrad = C.transformValue(bgi, 'bg');
          if (transformedGrad) {
            recordInline(el, 'background-image', transformedGrad);
          }
        }
      }
    }

    /* ---------------- FAZ B: METİN + KENARLIK ---------------- */

    if (!doFg) return;

    // 4. METİN — KONTRAST GARANTİSİ (motorun en kritik kuralı)
    //
    //    Metnin TONU ve doygunluğu korunur; yalnızca AÇIKLIĞI, etkin arka plana göre
    //    hedef kontrastı sağlayacak kadar kaydırılır. Böylece:
    //      • koyu zeminde kalan koyu/renkli metin (örn. saf mavi link rgb(0,0,238)) okunur olur
    //      • açık zeminde kalan açık metin koyulaşır
    //      • marka kimliği korunur (mavi link yine mavidir, sadece parlaklaşır)
    //
    //    Bu faz FAZ A'dan SONRA çalışır; yani zeminler çoktan karartılmıştır ve
    //    effectiveBgOf güncel değeri okur. Dinamik içerikte sıralama hatası olmaz.
    //    Buton/CTA içindeki metinlerde hedef daha yüksektir -> "yazının belirginliğini artır".
    var fgParsed = C.parse(cs.color);
    if (fgParsed && fgParsed.a >= 0.5) {
      var bgEff = effectiveBgOf(el);
      if (bgEff) {
        var inBtn = el.closest ? el.closest('button, [role="button"], a') : null;
        var fixedFg = C.ensureContrast(fgParsed, bgEff, inBtn ? 6.0 : 4.5);
        if (fixedFg) recordInline(el, 'color', C.toCss(fixedFg));
      }
    }

    // 5. KENARLIKLAR: SADECE açık nötr kenarlıklar (#ddd, #e0e0e0)
    if (cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none') {
      var bTop = C.parse(cs.borderTopColor);
      if (bTop && C.isLightBorder(bTop)) {
        recordInline(el, 'border-top-color', '#2c2f37');
      }
    }
    if (cs.borderRightWidth !== '0px' && cs.borderRightStyle !== 'none') {
      var bRight = C.parse(cs.borderRightColor);
      if (bRight && C.isLightBorder(bRight)) {
        recordInline(el, 'border-right-color', '#2c2f37');
      }
    }
    if (cs.borderBottomWidth !== '0px' && cs.borderBottomStyle !== 'none') {
      var bBottom = C.parse(cs.borderBottomColor);
      if (bBottom && C.isLightBorder(bBottom)) {
        recordInline(el, 'border-bottom-color', '#2c2f37');
      }
    }
    if (cs.borderLeftWidth !== '0px' && cs.borderLeftStyle !== 'none') {
      var bLeft = C.parse(cs.borderLeftColor);
      if (bLeft && C.isLightBorder(bLeft)) {
        recordInline(el, 'border-left-color', '#2c2f37');
      }
    }
  }

  /* =========================================================================
   * YÜRÜYÜŞ DÖNGÜSÜ — İKİ FAZLI
   *
   * FAZ A ('bg'): kök zemin + element zeminleri + arka plan resimleri + canvas zeminleri
   * FAZ B ('fg'): metin kontrast garantisi + kenarlıklar
   *
   * NEDEN İKİ FAZ:
   * Dinamik siteler (Bing arama sonuçları, SPA'lar) içeriği SONRADAN ekler. Tek
   * fazlı işlemede metin işlenirken kartın zemini henüz beyazdır; motor "koyu metin
   * üstü beyaz zemin, sorun yok" deyip geçer. Sonra kart koyulaştırılınca metin koyu
   * kalır ve okunamaz hale gelir (Bing'de 53 element tam bu yüzden bozulmuştu).
   *
   * İki faz bunu kökten çözer: önce TÜM zeminler karartılır, zemin önbelleği
   * sıfırlanır, sonra TÜM metinler GÜNCEL zeminlere göre kontrast kontrolünden geçer.
   * ========================================================================= */

  var BATCH = 400;

  /* Bir kökün TÜM elementlerini (kökün kendisi dahil) BİR KEZ topla.
     querySelectorAll pahalıdır; iki fazda iki kez çağırmak yerine tek liste kullanılır. */
  function collectEls(root) {
    var out = [];
    if (root !== document && root.nodeType === 1) out.push(root);
    var els;
    try { els = root.querySelectorAll('*'); } catch (e) { return out; }
    for (var i = 0; i < els.length; i++) out.push(els[i]);
    return out;
  }

  /* İKİ FAZLI, PARÇALI (chunked) yürüyüş — tek kök için.
     Faz A: tüm zeminler karartılır.  →  zemin önbelleği sıfırlanır.
     Faz B: metin/kenarlıklar GÜNCEL zeminlere göre işlenir. */
  function walkRootTwoPhase(root) {
    if (!isDarkActive) return;
    var els = collectEls(root);
    var len = els.length;
    var i = 0;

    // İlk 800 element senkron işlenir → sayfa açılışında anında karanlık görünür
    var syncEnd = Math.min(len, 800);
    for (; i < syncEnd; i++) processElement(els[i], 'bg');

    function stepFg() {
      if (!isDarkActive) return;
      var end = Math.min(i + BATCH, len);
      for (; i < end; i++) processElement(els[i], 'fg');
      if (i < len) setTimeout(stepFg, 0);
    }

    function stepBg() {
      if (!isDarkActive) return;
      var end = Math.min(i + BATCH, len);
      for (; i < end; i++) processElement(els[i], 'bg');
      if (i < len) { setTimeout(stepBg, 0); return; }
      // FAZ A tamamlandı: önbellek bayatladı, Faz B güncel zeminleri okumalı
      bgCache = new WeakMap();
      i = 0;
      stepFg();
    }

    if (i < len) setTimeout(stepBg, 0);
    else { bgCache = new WeakMap(); i = 0; stepFg(); }
  }

  function runPass(roots) {
    roots.forEach(walkRootTwoPhase);
  }

  function scheduleWalk() {
    if (walkScheduled || !isDarkActive) return;
    walkScheduled = true;
    setTimeout(function () {
      walkScheduled = false;
      if (!isDarkActive) return;
      var roots = Array.from(walkQueue);
      walkQueue.clear();
      runPass(roots);
    }, 0);
  }

  function observeAndQueueRoot(root) {
    if (!root) return;
    walkQueue.add(root);
    scheduleWalk();

    var obs = new MutationObserver(function (muts) {
      if (!isDarkActive) return;
      var changed = false;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'attributes') {
          var t = m.target;

          // Bu elemente yazdığımız stiller HÂLÂ yerinde mi?
          //  • Hepsi yerindeyse mutasyon bizimdir (MARK sınıfı / kendi yazdığımız
          //    değer) → atla, gereksiz yeniden işleme olmasın.
          //  • Biri bile bozulmuşsa sayfa stilimizi EZMIŞTİR → yeniden işle.
          //    (Eskiden işaretli elementler körü körüne atlanıyordu; sayfa stilimizi
          //     silip yeniden render ettiğinde element karanlık modsuz kalıyordu —
          //     Bing'in "Rewards" rozeti tam bu yüzden okunamaz kalmıştı.)
          var recs = appliedStyles.get(t);
          var needs = true;
          if (recs) {
            needs = false;
            recs.forEach(function (rec, prop) {
              if (rec.written !== null &&
                  normCss(t.style.getPropertyValue(prop)) !== normCss(rec.written)) {
                needs = true;
              }
            });
          }
          if (needs) { walkQueue.add(t); changed = true; }
        } else {
          for (var j = 0; j < m.addedNodes.length; j++) {
            var n = m.addedNodes[j];
            if (n.nodeType !== 1) continue;
            // Yeni bir STİL SAYFASI geldiyse TÜM sayfa yeniden değerlendirilmeli:
            // geç yüklenen CSS hesaplanan stilleri topluca değiştirmiş olabilir.
            if (n.tagName === 'STYLE' || n.tagName === 'LINK') {
              walkQueue.add(document); changed = true; continue;
            }
            walkQueue.add(n); changed = true;
          }
        }
      }
      // Tek tek processElement çağırmak yerine kuyruğa bırakılır: yeni içerik de
      // iki fazdan (zemin -> metin) geçmeli, yoksa aynı sıralama hatası tekrarlar.
      if (changed) scheduleWalk();
    });

    obs.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'data-theme']
    });
    activeObservers.push(obs);
  }

  /* =========================================================================
   * KARANLIK MOD BAŞLAT / TEMİZLE
   * ========================================================================= */

  /* Geç yüklenen CSS ve JS ile sonradan değişen hesaplanan stiller için
     KADEMELİ TAZELEME. MutationObserver yalnızca DOM değişikliklerini görür;
     sayfa `<link rel=stylesheet>` yükleyip rengi CSS ile değiştirdiğinde
     hiçbir nitelik değişmez ve motor haberdar olmaz. Bu turlar o boşluğu kapatır
     (Bing'in geç render edilen "Rewards" rozeti tam bu yüzden düzeltilmemiş kalıyordu).
     Turlar sınırlıdır ve karanlık mod kapanınca iptal edilir — pil tüketmez. */
  var REFRESH_SCHEDULE = [600, 1500, 3000, 5000, 8000, 12000];
  var refreshTimers = [];

  function scheduleRefreshTours() {
    clearRefreshTours();
    REFRESH_SCHEDULE.forEach(function (ms) {
      refreshTimers.push(setTimeout(function () {
        if (!isDarkActive) return;
        bgCache = new WeakMap();
        walkQueue.add(document);
        scheduleWalk();
      }, ms));
    });
  }

  function clearRefreshTours() {
    refreshTimers.forEach(function (t) { try { clearTimeout(t); } catch (e) {} });
    refreshTimers = [];
  }

  function startDark() {
    if (isDarkActive) {
      // Tazeleme turu: sayfa hydration sırasında <style> etiketini silmiş veya zeminleri değiştirmiş olabilir
      ensureBaseStyle();
      bgCache = new WeakMap();
      walkQueue.add(document);
      scheduleWalk();
      scheduleRefreshTours();
      return;
    }
    isDarkActive = true;
    bgCache = new WeakMap();
    ensureBaseStyle();
    observeAndQueueRoot(document);
    scheduleRefreshTours();
  }

  function clearDark() {
    isDarkActive = false;
    walkScheduled = false;
    walkQueue.clear();
    bgCache = new WeakMap();
    clearRefreshTours();

    activeObservers.forEach(function (o) { try { o.disconnect(); } catch (e) {} });
    activeObservers = [];

    appliedStyles.forEach(function (propMap, el) {
      propMap.forEach(function (rec, prop) {
        try {
          if (rec.value) el.style.setProperty(prop, rec.value, rec.priority || '');
          else el.style.removeProperty(prop);
        } catch (e) {}
      });
      try { el.classList.remove(MARK); } catch (e) {}
    });
    appliedStyles.clear();

    var st = document.getElementById(STYLE_ID);
    if (st) st.remove();
  }

  /* =========================================================================
   * UYGULA (PARLAKLIK VE KARANLIK MOD TAMAMEN BAĞIMSIZ)
   * ========================================================================= */

  function apply(rawCfg) {
    currentCfg = normalize(rawCfg);

    // 1. PARLAKLIK (DIM): Karanlık moddan tamamen bağımsız, her zaman çalışır
    applyDim(currentCfg.dim);

    // 2. KARANLIK MOD: Yalnızca darkEnabled açıksa ve zamanlama uygunsa çalışır
    var scheduleOff = currentCfg.schedule.enabled && !inScheduleWindow(currentCfg.schedule);
    var shouldRunDark = currentCfg.darkEnabled && !scheduleOff;

    if (shouldRunDark) {
      startDark();
    } else {
      clearDark(); // Karanlık mod kapalıysa tüm stiller anında normale döner
    }

    return shouldRunDark || currentCfg.dim > 0;
  }

  function clear() {
    clearDark();
    applyDim(0);
    currentCfg = null;
  }

  function state() {
    return {
      darkActive: isDarkActive,
      dimActive: !!(currentCfg && currentCfg.dim > 0),
      dimValue: currentCfg ? currentCfg.dim : 0,
      elementsModified: appliedStyles.size
    };
  }

  return {
    apply: apply,
    clear: clear,
    clearDark: clearDark,
    applyDim: applyDim,
    state: state,
    normalize: normalize
  };
})();
