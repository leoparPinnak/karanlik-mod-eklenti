/*
 * content.js — ayar köprüsü.
 * chrome.storage.local'dan SADECE mevcut siteye/URL'ye ait ayarları okur, DKEngine'e aktarır.
 *
 * MİMARİ:
 * - Global ayar YOKTUR: bir site için kayıtlı ayar yoksa karanlık mod kapalı, parlaklık 0'dır.
 * - darkEnabled: Karanlık mod açık mı? (Site bazında kalıcı)
 * - dim: Ekran parlaklığı (0 = normal parlaklık; site bazında kalıcı, karanlık moddan bağımsız)
 * - schedule: Gece zamanlaması (Site bazında kalıcı)
 * - SITE_FIXES: İnatçı siteler için kesin stil düzeltmeleri (z2u vb.)
 */
(function () {
  'use strict';
  if (window.__dkContentLoaded) return;
  window.__dkContentLoaded = true;

  /* ---------- siteye özel stil düzeltmeleri (Dark Reader tarzı) ---------- */
  var SITE_FIXES = {
    'z2u.com': [
      '.history-bg, .communityRatingsWrapper { background-image: none !important; background-color: #16171b !important; }'
    ].join('\n'),
    'linkedin.com': [
      'header.global-nav__wrapper { background-color: #191919 !important; }'
    ].join('\n')
  };

  var fixStyleEl = null;

  function siteKeyFromUrl(url) {
    try {
      var u = new URL(url);
      if (u.protocol === 'file:') return 'file:' + u.pathname;
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.host.replace(/^www\./i, '').toLowerCase();
    } catch (e) {
      return '';
    }
  }

  function siteKey() {
    try { return siteKeyFromUrl(top.location.href) || siteKeyFromUrl(location.href); }
    catch (e) { return siteKeyFromUrl(location.href); }
  }

  function applySiteFixes(host, darkOn) {
    if (!host) return;
    if (!darkOn) {
      if (fixStyleEl) fixStyleEl.textContent = '';
      return;
    }
    var hostnameOnly = host.split(':')[0];
    var css = Object.keys(SITE_FIXES)
      .filter(function (h) { return hostnameOnly === h || hostnameOnly.endsWith('.' + h); })
      .map(function (h) { return SITE_FIXES[h]; })
      .join('\n');
    if (!css) {
      if (fixStyleEl) fixStyleEl.textContent = '';
      return;
    }
    if (!fixStyleEl) {
      fixStyleEl = document.createElement('style');
      fixStyleEl.id = 'dk-site-fixes';
      fixStyleEl.className = 'dk-own';
      (document.head || document.documentElement).appendChild(fixStyleEl);
    }
    fixStyleEl.textContent = css;
  }

  function resolveAndApply(settings) {
    var host = siteKey();
    var sitesMap = (settings && settings.sites && typeof settings.sites === 'object') ? settings.sites : {};
    var perSite = (host && sitesMap[host]) ? sitesMap[host] : null;
    var defaultDark = settings && settings.defaultDark !== false;

    // Bu siteye özel ayar varsa o geçerlidir; yoksa kullanıcının belirlediği varsayılan (varsayılan: açık) uygulanır.
    var darkOn;
    if (perSite && perSite.darkEnabled !== undefined) {
      darkOn = !!perSite.darkEnabled;
    } else if (perSite && perSite.enabled !== undefined) {
      darkOn = !!perSite.enabled;
    } else {
      darkOn = defaultDark;
    }

    var dimVal = (perSite && perSite.dim !== undefined && perSite.dim !== null) ? Number(perSite.dim) : 0;
    if (isNaN(dimVal) || dimVal < 0) dimVal = 0;

    applySiteFixes(host, !!darkOn);

    var merged = {
      darkEnabled: !!darkOn,
      dim: dimVal,
      schedule: { enabled: false, from: '22:00', to: '07:00' }
    };

    DKEngine.apply(merged);

    try {
      chrome.runtime.sendMessage({
        type: 'dk-status',
        status: darkOn ? 'dark-on' : (dimVal > 0 ? 'dim-on' : 'off'),
        host: host,
        url: location.href
      });
    } catch (e) {}
  }

  function load() {
    try {
      chrome.storage.local.get({ sites: {}, defaultDark: true }, function (s) {
        if (chrome.runtime.lastError) return;
        resolveAndApply(s);
      });
    } catch (e) {}
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (changes.sites || changes.defaultDark) load();
    });

    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || msg.type !== 'dk-apply') return;
      load();
      sendResponse({ ok: true });
      return true;
    });
  } catch (e) {}

  load();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load, { once: true });
  }
  window.addEventListener('load', load, { once: true });
  window.addEventListener('pageshow', load);
  window.addEventListener('popstate', load);
  window.addEventListener('hashchange', load);
  document.addEventListener('prerenderingchange', load);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) load();
  });
})();
