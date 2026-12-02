/* popup.js — Minimalist, sadece site/URL bazlı Karanlık Mod & Parlaklık Kontrolü */

const $ = (id) => document.getElementById(id);

let host = '';
let currentTabId = null;
let sites = {};
let defaultDark = true;

const CONTENT_FILES = ['content/colors.js', 'content/engine.js', 'content/content.js'];

function siteKeyFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return 'file:' + u.pathname;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.host.replace(/^www\./i, '').toLowerCase();
  } catch (e) {
    return '';
  }
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function siteCfg() {
  return (host && sites[host]) ? sites[host] : {};
}

function setControlsDisabled(disabled) {
  $('darkToggle').disabled = disabled;
  $('dim').disabled = disabled;
  $('resetSite').disabled = disabled;
}

function updateSliderFill(brightness) {
  const pct = ((brightness - 15) / (100 - 15)) * 100;
  $('dim').style.setProperty('--pct', Math.max(0, Math.min(100, pct)) + '%');
}

/* ---------- RENDER ---------- */

function render() {
  const s = siteCfg();

  // 1. Karanlık Mod: bu sitenin kendi ayarı varsa onu kullan, yoksa varsayılanı (defaultDark)
  const isDarkOn = s.darkEnabled !== undefined ? !!s.darkEnabled :
                   (s.enabled !== undefined ? !!s.enabled : defaultDark);
  $('darkToggle').checked = isDarkOn;

  // 2. Ekran Parlaklığı: varsayılan %100 (sağda), sola çektikçe azalır
  const currentDim = (s.dim !== undefined && s.dim !== null) ? Number(s.dim) : 0;
  const safeDim = isNaN(currentDim) ? 0 : Math.min(85, Math.max(0, currentDim));
  const brightness = 100 - safeDim;
  $('dim').value = brightness;
  $('dimVal').textContent = brightness + '%';
  updateSliderFill(brightness);

  // 3. Yeni sitelerde varsayılan karanlık mod ayarı
  $('defaultDarkToggle').checked = defaultDark;
  const stEl = $('defaultDarkState');
  stEl.textContent = defaultDark ? 'Açık' : 'Kapalı';
  stEl.classList.toggle('off', !defaultDark);
}

/* ---------- KAYDETME (Anında, gecikmesiz) ---------- */

function showError(msg) {
  const box = $('errBox');
  if (!box) return;
  if (!msg) {
    box.hidden = true;
    box.textContent = '';
  } else {
    box.hidden = false;
    box.textContent = msg;
  }
}

async function applyToCurrentTab() {
  if (currentTabId == null) return;
  try {
    await chrome.tabs.sendMessage(currentTabId, { type: 'dk-apply' });
    showError('');
  } catch (e) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTabId },
        files: CONTENT_FILES
      });
      await chrome.tabs.sendMessage(currentTabId, { type: 'dk-apply' }).catch(() => {});
      showError('');
    } catch (e2) {
      const m = String(e2 && e2.message || e2 || '');
      if (/Cannot access|permission|host/i.test(m)) {
        showError('Chrome bu sitede eklenti erişimini engelliyor. Eklenti Ayrıntıları → Site erişimi: "Tüm sitelerde" yapın.');
      } else {
        showError('Sayfaya uygulanamadı: ' + m);
      }
    }
  }
}

async function persistAndNotify(renderFirst) {
  if (renderFirst) render();
  if (!host) return;
  await chrome.storage.local.set({ sites });
  await applyToCurrentTab();
}

function setSite(patch) {
  if (!host) return;
  sites[host] = { ...siteCfg(), ...patch };
}

/* ---------- OLAYLAR ---------- */

$('darkToggle').addEventListener('change', (e) => {
  const checked = e.target.checked;
  setSite({ darkEnabled: checked, enabled: checked });
  persistAndNotify(true);
});

$('dim').addEventListener('input', (e) => {
  const brightness = +e.target.value;
  $('dimVal').textContent = brightness + '%';
  updateSliderFill(brightness);
  setSite({ dim: 100 - brightness });
  persistAndNotify(false);
});

$('defaultDarkToggle').addEventListener('change', async (e) => {
  defaultDark = e.target.checked;
  render();
  await chrome.storage.local.set({ defaultDark });
  await applyToCurrentTab();
});

$('resetSite').addEventListener('click', () => {
  if (!host) return;
  delete sites[host];
  persistAndNotify(true);
});

/* ---------- BAŞLAT ---------- */

(async () => {
  const tab = await activeTab();
  currentTabId = tab && tab.id != null ? tab.id : null;
  host = siteKeyFromUrl(tab && tab.url || '');

  const data = await chrome.storage.local.get({ sites: {}, defaultDark: true });
  sites = (data && data.sites && typeof data.sites === 'object') ? data.sites : {};
  defaultDark = data.defaultDark !== false;

  if (!host) {
    $('siteHost').textContent = 'Bu sayfada kullanılamaz';
    setControlsDisabled(true);
    render();
    return;
  }

  $('siteHost').textContent = host;
  setControlsDisabled(false);
  render();
  // Popup açıldığında sekmede script henüz çalışmıyorsa otomatik tetikle / izin hatasını göster
  applyToCurrentTab();
})();
