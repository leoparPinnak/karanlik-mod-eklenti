# 🌙 Karanlık Mod & Bağımsız Parlaklık (Chrome MV3)

Her web sitesinde **akıllı karanlık tema** ve **karanlık moddan bağımsız ekran parlaklığı** sağlayan Chrome eklentisi. Modern framework siteleri (React, Vue, Angular, Astro, Tailwind v4, MUI), gölge DOM (shadow DOM), dinamik içerik ve cross-origin iframe'ler için tasarlandı.

## Temel Tasarım İlkeleri

| # | İlke | Neden |
|---|---|---|
| 1 | **Kontrast garantisi** | Motorun en kritik kuralı. Bir metnin etkin arka planına göre WCAG kontrastı 4.5:1'in altındaysa, metnin **tonu ve doygunluğu korunarak** yalnızca açıklığı kaydırılır. Koyu zeminde kalan saf mavi link (`rgb(0,0,238)`) açık maviye döner — **mavi kalır ama okunur olur**. |
| 2 | **Sadece beyaz/açık nötr zeminler karartılır** | Renkli marka zeminleri (turuncu, mavi, mor, yeşil, kırmızı) ve zaten koyu zeminler **asla** değiştirilmez. |
| 3 | **Görsel ve videolara sıfır müdahale** | `img`, `video`, `picture`, `canvas`, `svg` etiketlerine filtre/opaklık/stil yazılmaz. Şeffaf PNG'lerin içindeki yazılar korunur. |
| 4 | **Parlaklık tamamen bağımsız** | `dim = 0` → sayfanın %100 normal parlaklığı, sıfır overlay. Karanlık mod kapalıyken de parlaklık kısılabilir. |
| 5 | **Geri alınabilirlik** | Tüm inline değişiklikler kaydedilir; karanlık mod kapatılınca sayfa **birebir** eski haline döner. |

## Özellikler

- **Hassas karanlık motoru** — sadece beyaz/açık gri zeminleri (`#fff`, `#fafafa`, `#f0f2f5`) koyulaştırır; `background-image` gradyanlarının beyaz duraklarını çevirir; beyaz doku resimlerini (`-bg.jpg`, `texture`, `pattern`) kaldırır.
- **Kontrast garantisi** — okunamayan metni bulup düzeltir; renk kimliğini korur (yarı saydam metinlerin görünen rengi harmanlanarak hesaplanır).
- **Renklilik ölçüsü CHROMA** — `max-min` kanal farkı kullanılır. HSL doygunluğu çok açık renklerde patlar (`#f0f8ff` → S=1.0) ve kırık beyazları "renkli" sanardı; chroma bu yanılgıyı kaldırır (Hacker News'in krem tablosu `#f6f6ef` artık karartılıyor).
- **Görsel muafiyeti MUTLAK** — `img`, `video`, `picture`, `svg` etiketlerine hiçbir koşulda filtre, opaklık veya stil yazılmaz. Tam ekran hero görselleri de dâhil.
- **Bağımsız parlaklık** — 0–85% siyah overlay, karanlık moddan ayrı.
- **Site bazlı hafıza** — her sitenin kendi karanlık mod ve parlaklık ayarı (`chrome.storage.sync`).
- **Otomatik gece modu** — belirli saat aralığında (gece yarısını geçen aralıklar dahil) otomatik devreye girer.
- **Zemin canvas desteği** — ekranı kaplayan beyaz WebGL/3D canvas'lar (Antigravity gibi) koyu tona çevrilir; küçük canvas'lar (grafik, harita, çizim) korunur.
- **Gölge DOM desteği** — ata zinciri `getRootNode().host` ile gölge kök sınırını geçer; hem motor hem denetim gölge DOM'un içine girer.
- **Geç yüklenen CSS** — sayfa sonradan stil sayfası yükleyip rengi CSS ile değiştirdiğinde MutationObserver bunu göremez; kademeli tazeleme turları (600 ms → 12 s, kapatınca iptal edilir) bu boşluğu kapatır.
- **Klavye kısayolları** — `Alt+Shift+D` karanlık mod · `Alt+Shift+B` parlaklık döngüsü.
- **Durum rozeti** — yeşil `●` karanlık mod, mavi `◐` sadece parlaklık.

## Kurulum ve Güncelleme

1. `chrome://extensions` → **Geliştirici modu** açık.
2. **Paketlenmemiş uzantıyı yükle** → `karanlik-mod-eklenti` klasörünü seç.
3. **Dosyalar güncellendiğinde**: eklenti kartındaki **Yenile (🔄)** butonuna bas, sonra açık sekmeleri **F5** ile yenile. Chrome yerel dosya değişikliğini açık sekmelere otomatik yansıtmaz.

### Varsayılanlar — hepsi KAPALI (opt-in)

Yeni kurulumda **hiçbir site otomatik kararmaz**. Kullanıcı istediği sitede popup'tan
açar; ayar o site için saklanır ve sonraki ziyaretlerde hatırlanır.

| Ayar | Varsayılan | Nerede saklanır |
|---|---|---|
| Karanlık mod | **kapalı** | site bazlı (`sites[host].darkEnabled`) |
| Ekran parlaklığı kısma | 0 (müdahale yok) | site bazlı (`sites[host].dim`) |
| Otomatik gece modu | kapalı | global (`global.schedule`) |

Görsellere müdahale eden **hiçbir ayar yoktur** — görsel muafiyeti mutlaktır.

`Alt+Shift+D` kısayolu o sitede karanlık modu anında açar/kapatır.

## Mimari

```
karanlik-mod-eklenti/
├── manifest.json          # MV3: all_frames, match_about_blank, document_start
├── background.js          # Service worker: rozet, kısayollar, varsayılanlar
├── content/
│   ├── colors.js          # Renk motoru: parse (hex/rgb/hsl/oklch/oklab), kontrast, ensureContrast
│   ├── engine.js          # Karanlık mod + bağımsız parlaklık çekirdeği (chrome.* KULLANMAZ)
│   └── content.js         # Ayar köprüsü (chrome.storage) + siteye özel düzeltmeler
├── popup/                 # Arayüz: karanlık mod switch + bağımsız parlaklık
└── icons/                 # 16/32/48/128 px
```

`engine.js` bilinçli olarak `chrome.*` API'si kullanmaz — böylece motor **gerçek sitelerde CDP ile doğrudan enjekte edilip ölçülebilir**.

### İşlem sırası (element başına)

1. **Kök zemin** (`html`/`body`) — şeffaf veya açık ise koyu zemin atanır. (`getComputedStyle` şeffaflığı `'transparent'` değil `'rgba(0, 0, 0, 0)'` döndürür; tespit **alfa** üzerinden yapılır.)
2. **Zemin** — sadece opak beyaz/açık nötr zeminler koyulaştırılır.
3. **Arka plan resmi** — beyaz dokular kaldırılır, gradyanların beyaz durakları çevrilir.
4. **Metin** — etkin arka plan (ata zincirinden çözülür, yarı saydamlar harmanlanır) hesaplanır ve **kontrast garantisi** uygulanır.
5. **Kenarlıklar** — sadece açık nötr kenarlıklar koyulaştırılır.

## Test Altyapısı

```bash
node test/colors.test.js      # 37 birim testi — renk motoru + kontrast garantisi
node test/audit.js --port N   # 108 gerçek site üzerinde otomatik denetim
node test/probe.js <url> --port N [--dark] [--exprFile q.js]   # tek site DERİN inceleme
node test/inject.js <url> <etiket> --port N                    # tek site görsel doğrulama
```

`audit` hangi sitede sorun olduğunu söyler, `probe` **neden** olduğunu bulur: kendi
sekmesini açıp istenirse motoru kurar ve verilen JS sorgusunu çalıştırır
(`test/queries/` altındaki hazır sorgular kullanılabilir).

### Denetimin ölçtüğü metrikler (WCAG matematiğiyle)

| Metrik | Anlamı | Başarı ölçütü |
|---|---|---|
| `illegible` | Etkin arka planına göre kontrastı < 3.0 olan metin elementi | `after ≤ before` (regresyon yok) |
| `brightLarge` | Kendi opak zemini hâlâ parlak (>0.72) olan büyük element | anlamlı artış olmamalı |
| `mediaΔ` | Motordan sonra **eklenen** medya filtresi | `= 0` |
| `timeToDark` | Sayfa yenilendikten sonra `<body>` zemininin koyulaşma süresi | < ~1 s (FOUC yok) |
| `shadowRoots` | Sayfadaki açık gölge kökü sayısı | bilgi amaçlı |
| `blocked` | Bot/insan doğrulaması sayfası mı? | bu siteler **test edilemedi** sayılır |

Ölçüm **gölge DOM'un içine de girer** (`deepAll`) — aksi halde Reddit gibi sitelerde
sayfa boş görünür ve gerçek durum bilinmez.

Denetim her site için `before`/`after` görüntüsü saklar (`test/audit/`) ve `report.json` üretir.

> **Not 1:** Sitenin *kendi* tasarım kusurları (örn. beyaz metin üstü turuncu zemin) motorun sorumluluğunda değildir; denetim yalnızca **farkı** (regresyonu) arar.
>
> **Not 2:** Cloudflare/bot korumalı siteler (Reddit, Ekşi Sözlük, npm, Udemy vb.) otomasyon denetiminde gerçek içeriği göstermez; denetim bunları dürüstçe "🛡 test edilemedi" olarak işaretler — PASS saymaz.

### Son denetim sonucu (108 site)

```
✅ PASS: 86    ⚠️ WARN: 2    ❌ FAIL: 0    ⏭ test edilemedi: 20
```

Motor yalnızca regresyon yapmıyor, **okunabilirliği aktif olarak artırıyor**:
`tradingview` 27→0, `idefix` 26→19, `edx` 2→0 okunamaz metin; `mediamarkt-tr` 23→2
parlak kutu. Ortanca karanlığa geçiş süresi ~350 ms.

## Bilinen Sınırlamalar

- **Saf canvas içeriği** — canvas'a çizilmiş metin DOM'dan okunamaz. Zemin canvas'ları için merkez piksel örneklemesi kullanılır; WebGL `preserveDrawingBuffer: false` ise buffer okunamaz ve dokunulmaz.
- **Cross-origin iframe** — her çerçeve kendi content script'ini çalıştırır (`all_frames: true`); site ayarı üst çerçevenin host'u üzerinden çözülür.
- **Bot korumalı siteler** — bazı siteler otomasyon denetiminde içerik göstermez; denetim raporunda "atlandı" olarak işaretlenir.
- **SPA/gölge DOM** — sayfa tam render olmadan ölçüm düşük güvenilirdir; denetim raporunda `lowConfidence` alanı bunu belirtir.
