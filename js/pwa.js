// 云祥家具城 PWA 安装引导、Service Worker 注册与离线检测
(function (global) {
  'use strict';

  var YX = global.YX;
  var deferredPrompt = null;

  function detectEnv() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var isWechat = /micromessenger/.test(ua);
    var isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /android/.test(ua);
    var isStandalone = (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) || Boolean(navigator.standalone);
    return { isWechat: isWechat, isIOS: isIOS, isAndroid: isAndroid, isStandalone: isStandalone };
  }

  function registerSW(onUpdateReady) {
    if (!('serviceWorker' in navigator)) return;
    global.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', function () {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              if (typeof onUpdateReady === 'function') {
                onUpdateReady();
              } else {
                YX.showToast('发现展厅新内容，刷新即可更新');
              }
            }
          });
        });
      }).catch(function () {});
    });
  }

  function setupInstallListeners(onPromptAvailable) {
    global.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      if (typeof onPromptAvailable === 'function') onPromptAvailable(true);
    });
    global.addEventListener('appinstalled', function () {
      deferredPrompt = null;
      YX.showToast('已安装云祥家具城到桌面', 'success');
      if (typeof onPromptAvailable === 'function') onPromptAvailable(false);
    });
  }

  async function triggerNativeInstall() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    try {
      var res = await deferredPrompt.userChoice;
      deferredPrompt = null;
      return res && res.outcome === 'accepted';
    } catch (e) {
      return false;
    }
  }

  function hasNativePrompt() {
    return Boolean(deferredPrompt);
  }

  function setupOfflineBanner(bannerEl) {
    if (!bannerEl) return;
    function sync() {
      var offline = !navigator.onLine;
      bannerEl.hidden = !offline;
    }
    global.addEventListener('online', function () {
      sync();
      YX.showToast('网络已恢复，正在同步最新商品', 'success');
    });
    global.addEventListener('offline', sync);
    sync();
  }

  YX.PWA = {
    detectEnv: detectEnv,
    registerSW: registerSW,
    setupInstallListeners: setupInstallListeners,
    triggerNativeInstall: triggerNativeInstall,
    hasNativePrompt: hasNativePrompt,
    setupOfflineBanner: setupOfflineBanner
  };
})(window);
