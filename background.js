/*
 * background.js (MV3 service worker)
 * - Sekme rozeti: karanlık mod açıkken yeşil ●, sadece parlaklık kısıkken mavi ◐
 * - Klavye kısayolları: toggle-dark (Alt+Shift+D), dim-cycle (Alt+Shift+B)
 * - Sadece site/URL bazlı kalıcı depolama (chrome.storage.local) — global ayar yok
 */

async function ensureLocalStorage() {
  const local = await chrome.storage.local.get(['sites', 'migratedFromSync']);
  if (local.migratedFromSync) return;

  const nextSites = (local.sites && typeof local.sites === 'object') ? { ...local.sites } : {};
  try {
    const synced = await chrome.storage.sync.get({ sites: {} });
    if (synced && synced.sites && typeof synced.sites === 'object') {
      for (const [k, v] of Object.entries(synced.sites)) {
        if (k && v && typeof v === 'object' && !nextSites[k]) {
          nextSites[k] = v;
        }
      }
    }
  } catch (e) {}

  await chrome.storage.local.set({ sites: nextSites, migratedFromSync: true });
}

const CONTENT_FILES = ['content/colors.js', 'content/engine.js', 'content/content.js'];

async function applyToTab(tabId) {
  if (tabId == null) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'dk-apply' });
  } catch (e) {
    // Sekme eklenti yenilenmeden önce açıktıysa content script yoktur; hemen enjekte et
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: CONTENT_FILES
      });
    } catch (e2) {}
  }
}

async function reinjectOpenTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: CONTENT_FILES
        }).catch(() => {});
      }
    }
  } catch (e) {}
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureLocalStorage();
  await reinjectOpenTabs();
});
chrome.runtime.onStartup.addListener(() => { ensureLocalStorage(); });

/* ---------- rozet ---------- */

const badgeState = new Map(); // tabId -> {status, host}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'dk-status') return;
  const tabId = sender.tab && sender.tab.id;
  if (tabId == null) return;
  if (sender.frameId !== 0) return;
  badgeState.set(tabId, msg);
  updateBadge(tabId, msg.status);
});

function updateBadge(tabId, status) {
  if (status === 'dark-on') {
    chrome.action.setBadgeText({ tabId, text: '●' });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#22c55e' }); // yeşil
  } else if (status === 'dim-on') {
    chrome.action.setBadgeText({ tabId, text: '◐' });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#3b82f6' }); // mavi
  } else {
    chrome.action.setBadgeText({ tabId, text: '' });
  }
}

chrome.tabs.onRemoved.addListener((tabId) => badgeState.delete(tabId));

/* ---------- kısayollar ---------- */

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

chrome.commands.onCommand.addListener(async (command) => {
  const tab = await activeTab();
  if (!tab || !tab.url) return;
  const host = siteKeyFromUrl(tab.url);
  if (!host) return;
  const store = await chrome.storage.local.get({ sites: {}, defaultDark: true });
  const sites = store.sites || {};
  const defaultDark = store.defaultDark !== false;

  if (command === 'toggle-dark') {
    const s = sites[host] || {};
    const cur = s.darkEnabled !== undefined ? !!s.darkEnabled :
                (s.enabled !== undefined ? !!s.enabled : defaultDark);
    const next = !cur;
    sites[host] = { ...s, darkEnabled: next, enabled: next };
    await chrome.storage.local.set({ sites });
    flashBadge(tab.id, next ? 'dark-on' : (s.dim > 0 ? 'dim-on' : 'off'));
  } else if (command === 'dim-cycle') {
    const steps = [0, 20, 40, 60];
    const s = sites[host] || {};
    const cur = Number(s.dim) || 0;
    const nextDim = steps[(steps.indexOf(cur) + 1) % steps.length];
    sites[host] = { ...s, dim: nextDim };
    await chrome.storage.local.set({ sites });
    const isDark = s.darkEnabled !== undefined ? !!s.darkEnabled :
                   (s.enabled !== undefined ? !!s.enabled : defaultDark);
    flashBadge(tab.id, isDark ? 'dark-on' : (nextDim > 0 ? 'dim-on' : 'off'));
  }
  await applyToTab(tab.id);
});

function flashBadge(tabId, status) {
  updateBadge(tabId, status);
  setTimeout(() => {
    const st = badgeState.get(tabId);
    if (st) updateBadge(tabId, st.status);
  }, 1200);
}

function isInjectableUrl(url) {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    badgeState.delete(tabId);
    chrome.action.setBadgeText({ tabId, text: '' });
  }
  const url = changeInfo.url || (tab && tab.url) || '';
  if (!isInjectableUrl(url)) return;

  if (changeInfo.status === 'complete' || changeInfo.url) {
    applyToTab(tabId);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (badgeState.has(tabId)) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab && isInjectableUrl(tab.url)) {
      applyToTab(tabId);
    }
  } catch (e) {}
});
